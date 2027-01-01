using System.Security.Cryptography;
using System.Text;
using Npgsql;
using NpgsqlTypes;

namespace Buyer.Store;

public sealed record OrderRecord(
    string Number, string Json, byte[]? Pdf, long Version, bool IsDemo, byte[] TokenHash);

public sealed record OrderEvent(
    long Version, string Stage, string PaymentStatus, DateTimeOffset ChangedAt);

public sealed class OrderStore(string connectionString) : IAsyncDisposable
{
    private readonly NpgsqlDataSource _db = NpgsqlDataSource.Create(connectionString);

    public ValueTask DisposeAsync() => _db.DisposeAsync();

    // The mutable row holds only access control and the current version pointer.
    // An invoice and its order are stored together in an append-only snapshot.
    private const string Schema = """
        SELECT pg_advisory_xact_lock(hashtext('buyer.portal.bootstrap'));
        CREATE TABLE IF NOT EXISTS buyer_orders (
            number text PRIMARY KEY CHECK (length(number) > 0),
            version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
            token_hash bytea,
            CONSTRAINT buyer_access CHECK (
                (number = '853933' AND token_hash IS NULL) OR
                (number <> '853933' AND token_hash IS NOT NULL AND octet_length(token_hash) = 32)
            )
        );
        CREATE TABLE IF NOT EXISTS buyer_order_versions (
            number text NOT NULL REFERENCES buyer_orders(number),
            version bigint NOT NULL CHECK (version > 0),
            document jsonb NOT NULL,
            invoice bytea,
            changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
            PRIMARY KEY (number, version),
            CHECK ((document->>'number') IS NOT DISTINCT FROM number),
            CHECK (coalesce(document->>'stage','') IN ('received','selection','offer','paid','shipped')),
            CHECK (coalesce(document->>'paymentStatus','') IN ('none','unpaid','paid'))
        );
        CREATE OR REPLACE FUNCTION buyer_no_history_edits() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'Order versions are append-only';
        END;
        $$;
        CREATE OR REPLACE TRIGGER buyer_keep_history
            BEFORE UPDATE OR DELETE ON buyer_order_versions
            FOR EACH STATEMENT EXECUTE FUNCTION buyer_no_history_edits();
        """;

    public async Task InitializeAsync(string demoOrderJson, byte[] demoPdf, CancellationToken ct)
    {
        await using var connection = await _db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await using var schema = new NpgsqlCommand(Schema, connection, tx);
        await schema.ExecuteNonQueryAsync(ct);

        const string seed = """
            WITH created AS (
                INSERT INTO buyer_orders (number) VALUES ('853933')
                ON CONFLICT DO NOTHING RETURNING number, version
            )
            INSERT INTO buyer_order_versions (number, version, document, invoice)
            SELECT number, version, $1 || '{"stage":"selection","paymentStatus":"unpaid"}'::jsonb, $2
            FROM created
            """;
        await using var cmd = new NpgsqlCommand(seed, connection, tx);
        AddDocument(cmd, demoOrderJson, demoPdf);
        await cmd.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<OrderRecord?> FindAsync(string number, CancellationToken ct)
    {
        const string sql = """
            SELECT document, invoice, version, token_hash
            FROM buyer_orders JOIN buyer_order_versions USING (number, version)
            WHERE number = $1
            """;
        await using var cmd = _db.CreateCommand(sql);
        cmd.Parameters.AddWithValue(number);
        await using var rows = await cmd.ExecuteReaderAsync(ct);
        if (!await rows.ReadAsync(ct)) return null;
        var demo = rows.IsDBNull(3);
        return new OrderRecord(number, rows.GetString(0),
            rows.IsDBNull(1) ? null : rows.GetFieldValue<byte[]>(1), rows.GetInt64(2),
            demo, demo ? [] : rows.GetFieldValue<byte[]>(3));
    }

    public async Task<bool> CreateAsync(
        string number, string buyerToken, string orderJson, byte[]? pdf, CancellationToken ct)
    {
        if (number == "853933") return false;
        ArgumentException.ThrowIfNullOrWhiteSpace(buyerToken);
        const string sql = """
            WITH created AS (
                INSERT INTO buyer_orders (number, token_hash) VALUES ($1, $2)
                ON CONFLICT DO NOTHING RETURNING number, version
            )
            INSERT INTO buyer_order_versions (number, version, document, invoice)
            SELECT number, version, $3, $4 FROM created
            """;
        await using var cmd = _db.CreateCommand(sql);
        cmd.Parameters.AddWithValue(number);
        cmd.Parameters.AddWithValue(SHA256.HashData(Encoding.UTF8.GetBytes(buyerToken)));
        AddDocument(cmd, orderJson, pdf);
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }

    public async Task<bool> ReplaceAsync(
        string number, long expectedVersion, string orderJson, byte[]? pdf, CancellationToken ct)
    {
        // PostgreSQL rechecks the version after a concurrent writer releases the row.
        // Both writes roll back together if the document fails a constraint.
        const string sql = """
            WITH advanced AS (
                UPDATE buyer_orders SET version = version + 1
                WHERE number = $1 AND version = $2 AND token_hash IS NOT NULL
                RETURNING number, version
            )
            INSERT INTO buyer_order_versions (number, version, document, invoice)
            SELECT number, version, $3, $4 FROM advanced
            """;
        await using var cmd = _db.CreateCommand(sql);
        cmd.Parameters.AddWithValue(number);
        cmd.Parameters.AddWithValue(expectedVersion);
        AddDocument(cmd, orderJson, pdf);
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }

    public async Task<IReadOnlyList<OrderEvent>> HistoryAsync(string number, CancellationToken ct)
    {
        const string sql = """
            SELECT version, document->>'stage', document->>'paymentStatus', changed_at
            FROM buyer_order_versions WHERE number = $1 ORDER BY version
            """;
        await using var cmd = _db.CreateCommand(sql);
        cmd.Parameters.AddWithValue(number);
        await using var rows = await cmd.ExecuteReaderAsync(ct);
        var history = new List<OrderEvent>();
        while (await rows.ReadAsync(ct))
            history.Add(new(rows.GetInt64(0), rows.GetString(1), rows.GetString(2),
                rows.GetFieldValue<DateTimeOffset>(3)));
        return history;
    }

    private static void AddDocument(NpgsqlCommand cmd, string json, byte[]? pdf)
    {
        cmd.Parameters.AddWithValue(NpgsqlDbType.Jsonb, json);
        cmd.Parameters.AddWithValue(NpgsqlDbType.Bytea, (object?)pdf ?? DBNull.Value);
    }
}
