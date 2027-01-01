using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Buyer.Api;
using Buyer.Store;
using Microsoft.Net.Http.Headers;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
var connection = builder.Configuration.GetConnectionString("Orders")
    ?? throw new InvalidOperationException("Set ConnectionStrings__Orders.");
var secret = builder.Configuration["IntegrationKey"];
if (!string.IsNullOrEmpty(secret) && (secret.Length < 32 || secret.Any(char.IsWhiteSpace)))
    throw new InvalidOperationException("IntegrationKey must have at least 32 characters and no spaces.");

var integrationHash = string.IsNullOrEmpty(secret) ? null : SHA256.HashData(Encoding.UTF8.GetBytes(secret));
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 8 * 1024 * 1024);
builder.Services.AddSingleton(_ => new OrderStore(connection));
builder.Services.AddProblemDetails();

var app = builder.Build();
var store = app.Services.GetRequiredService<OrderStore>();
var seeds = Path.Combine(AppContext.BaseDirectory, "Seed");
var demo = ReadOrder(await File.ReadAllTextAsync(Path.Combine(seeds, "order.json"))) with { Stage = "selection" };
var document = await File.ReadAllBytesAsync(Path.Combine(seeds, "invoice-demo.pdf"));
if (demo.Validate(document) is string error)
    throw new InvalidDataException(error);
await store.InitializeAsync(Serialize(demo.Normalize()), document, app.Lifetime.ApplicationStopping);

app.UseExceptionHandler();
app.Use(async (context, next) =>
{
    context.Response.Headers.CacheControl = "private, no-store";
    context.Response.Headers.XContentTypeOptions = "nosniff";

    // Reject writes before binding/deserializing an untrusted request body.
    if (HttpMethods.IsPost(context.Request.Method) || HttpMethods.IsPut(context.Request.Method))
    {
        if (!Matches(BearerHash(context.Request), integrationHash))
        {
            await Unauthorized(context.Response).ExecuteAsync(context);
            return;
        }
    }
    await next();
});

app.MapGet("/api/health", async (CancellationToken ct) =>
{
    await using var db = new NpgsqlConnection(connection);
    await db.OpenAsync(ct);
    await using var command = new NpgsqlCommand("SELECT 1", db);
    await command.ExecuteScalarAsync(ct);
    return Results.Ok(new { status = "ok" });
});

var orders = app.MapGroup("/api/orders");
orders.MapGet("/{number}", Read(Resource.Details));
orders.MapGet("/{number}/invoice", Read(Resource.Invoice));
orders.MapGet("/{number}/history", Read(Resource.History));

Delegate Read(Resource resource) => async Task<IResult> (
    string number, HttpContext http, string? scenario, bool? download, CancellationToken ct) =>
{
    if (!Order.ValidNumber(number)) return Results.NotFound();
    var hash = BearerHash(http.Request);
    if (number != Order.Demo && hash is null) return Unauthorized(http.Response);

    var record = await store.FindAsync(number, ct);
    if (record is null || (!record.IsDemo && !Matches(hash, record.TokenHash) && !Matches(hash, integrationHash)))
        return Results.NotFound();

    if (scenario is not null && (!record.IsDemo || !Order.Stages.Contains(scenario)))
        return Invalid("Неизвестный или недоступный сценарий.");

    if (resource == Resource.History)
        return Results.Ok(await store.HistoryAsync(number, ct));

    var order = ReadOrder(record.Json);
    if (scenario is not null) order = order.Preview(scenario);
    if (resource == Resource.Invoice)
    {
        if (record.Pdf is null || order.Invoice is null) return Results.NotFound();
        var etag = new EntityTagHeaderValue($"\"{Convert.ToHexString(SHA256.HashData(record.Pdf))}\"");
        return Results.File(record.Pdf, "application/pdf",
            fileDownloadName: download is true || !record.IsDemo ? order.Invoice.Filename : null,
            entityTag: etag, enableRangeProcessing: true);
    }

    return Results.Ok(new
    {
        order.Number, order.Stage, order.PaymentStatus, order.Currency, order.Payer, order.Items,
        order.Invoice, order.ProcessingNote, order.ProcessedCount, order.TotalCount, order.TotalKopecks,
        record.Version, record.IsDemo
    });
};

orders.MapPost("", async (WriteRequest input, CancellationToken ct) =>
{
    if (input.Order is null) return Invalid("Отсутствует заявка.");
    if (input.Order.Number == Order.Demo) return Results.StatusCode(403);
    if (input.Order.Validate(input.PdfBase64) is string message) return Invalid(message);

    var order = input.Order.Normalize();
    var buyerToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    if (!await store.CreateAsync(order.Number, buyerToken, Serialize(order), input.PdfBase64, ct))
        return Results.Conflict();
    return Results.Created($"/api/orders/{order.Number}", new { order.Number, buyerToken, version = 1 });
});

orders.MapPut("/{number}", async (string number, WriteRequest input, CancellationToken ct) =>
{
    if (number == Order.Demo) return Results.StatusCode(403);
    if (input.Order is null || input.Order.Number != number || input.ExpectedVersion is not > 0)
        return Invalid("Требуются совпадающий номер заявки и положительная версия.");
    if (input.Order.Validate(input.PdfBase64) is string message) return Invalid(message);

    var record = await store.FindAsync(number, ct);
    if (record is null) return Results.NotFound();
    var current = ReadOrder(record.Json);
    var next = input.Order.Normalize();
    if (record.Version != input.ExpectedVersion || !current.CanReplace(next) ||
        (current.PaymentStatus == "paid" && !record.Pdf.AsSpan().SequenceEqual(input.PdfBase64)))
        return Results.Conflict();

    if (!await store.ReplaceAsync(number, record.Version, Serialize(next), input.PdfBase64, ct))
        return Results.Conflict();
    return Results.Ok(new { number, version = record.Version + 1 });
});

await app.RunAsync();

static Order ReadOrder(string json) =>
    JsonSerializer.Deserialize<Order>(json, JsonSerializerOptions.Web)
    ?? throw new InvalidDataException("Invalid order JSON.");

static string Serialize(Order order) => JsonSerializer.Serialize(order, JsonSerializerOptions.Web);

static byte[]? BearerHash(HttpRequest request)
{
    string auth = request.Headers.Authorization.ToString();
    if (!auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) || auth.Length <= 7)
        return null;
    return SHA256.HashData(Encoding.UTF8.GetBytes(auth[7..]));
}

static bool Matches(byte[]? supplied, byte[]? expected) =>
    supplied is not null && expected is not null && CryptographicOperations.FixedTimeEquals(supplied, expected);

static IResult Unauthorized(HttpResponse response)
{
    response.Headers.WWWAuthenticate = "Bearer";
    return Results.Unauthorized();
}

static IResult Invalid(string detail) => Results.Problem(statusCode: 400, detail: detail);

enum Resource { Details, Invoice, History }
