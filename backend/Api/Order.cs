using System.Net.Mail;
using System.Text.RegularExpressions;

namespace Buyer.Api;

internal sealed record Payer(
    string Name, string Inn, string Kpp, string Address, string Email,
    bool IsFictional, string? Note);

internal sealed record Invoice(
    string Number, string? Filename, string? Url, bool IsTraining, string? Note);

internal sealed record Item(
    int Id, string ClientName, string? SupplierName, string? SupplierSku, int Quantity,
    string Unit, long? UnitPriceKopecks, long? LineTotalKopecks, string? ShippingEta, string Status);

internal sealed record WriteRequest(Order Order, byte[]? PdfBase64, long? ExpectedVersion);

internal sealed record Order(
    string Number, string Stage, string PaymentStatus, string Currency, Payer Payer,
    Item[] Items, Invoice? Invoice, string? ProcessingNote)
{
    public const string Demo = "853933";
    public static readonly string[] Stages = ["received", "selection", "offer", "paid", "shipped"];

    public int ProcessedCount => Items.Count(i => i.Status == "matched");
    public int TotalCount => Items.Length;
    public long? TotalKopecks => ProcessedCount == 0 ? null : Items.Sum(i => i.LineTotalKopecks ?? 0);

    public static bool ValidNumber(string? value) =>
        value is not null && Regex.IsMatch(value, @"\A[A-Za-z0-9_-]{1,48}\z");

    private static bool Text(string? value, int max = 512) =>
        !string.IsNullOrWhiteSpace(value) && value.Length <= max && !value.Any(char.IsControl);

    private static bool Optional(string? value) => value is null || Text(value);

    // Validation precedes multiplication so the sum of 500 lines fits a long
    // and the final result fits a JavaScript safe integer.
    public string? Validate(byte[]? pdf)
    {
        if (!ValidNumber(Number) || !Stages.Contains(Stage) || Currency != "RUB" || !Optional(ProcessingNote))
            return "Проверьте номер, этап, валюту и описание заявки.";

        if (Payer is null || !Text(Payer.Name) || !Text(Payer.Address) ||
            !Text(Payer.Inn, 12) || !Regex.IsMatch(Payer.Inn, @"\A[0-9]{10}([0-9]{2})?\z") ||
            !Text(Payer.Kpp, 9) || !Regex.IsMatch(Payer.Kpp, @"\A[0-9]{9}\z") ||
            !Text(Payer.Email, 254) || !MailAddress.TryCreate(Payer.Email, out var email) ||
            email.Address != Payer.Email || !Optional(Payer.Note))
            return "Некорректные реквизиты плательщика.";

        if (Items is not { Length: > 0 and <= 500 })
            return "В заявке должно быть от 1 до 500 строк.";

        var ids = new HashSet<int>();
        long total = 0;
        foreach (var item in Items)
        {
            if (item is null || item.Id <= 0 || !ids.Add(item.Id) || !Text(item.ClientName) ||
                item.Quantity is < 1 or > 1_000_000 || !Text(item.Unit, 32))
                return "Проверьте номера строк, наименования, количество и единицы измерения.";

            if (item.Status == "matched")
            {
                if (!Text(item.SupplierName) || !Optional(item.SupplierSku) || !Optional(item.ShippingEta) ||
                    item.UnitPriceKopecks is not (>= 1 and <= 9_000_000_000))
                    return "Для подобранного товара нужны наименование и положительная цена в копейках.";

                long line = item.UnitPriceKopecks.Value * item.Quantity;
                if (item.LineTotalKopecks is not null && item.LineTotalKopecks != line)
                    return "Сумма строки отличается от произведения цены и количества.";
                total += line;
            }
            else if (item.Status is not ("pending" or "unavailable") ||
                     item.UnitPriceKopecks != null || item.LineTotalKopecks != null ||
                     item.SupplierName != null || item.SupplierSku != null || item.ShippingEta != null)
                return "Для позиции без предложения укажите только исходные данные и статус.";
        }

        if (total > 9_007_199_254_740_991)
            return "Слишком большая сумма.";

        if ((Invoice is null) != (pdf is null))
            return "Реквизиты счёта и файл PDF передаются вместе.";

        if (Invoice is not null && (total == 0 || !Text(Invoice.Number, 80) ||
            !Optional(Invoice.Note) || !ValidPdf(pdf!)))
            return "Проверьте номер счёта, состав предложения и PDF до 5 МиБ.";

        var validState = Stage switch
        {
            "received" => Items.All(i => i.Status == "pending") && PaymentStatus == "none",
            "selection" => PaymentStatus == (Invoice is null ? "none" : "unpaid"),
            _ => Invoice != null && Items.All(i => i.Status != "pending") &&
                 PaymentStatus == (Stage == "offer" ? "unpaid" : "paid")
        };
        return validState ? null : "Этап, состав предложения, наличие счёта и статус оплаты несовместимы.";
    }

    private static bool ValidPdf(byte[] bytes)
    {
        if (bytes.Length is < 16 or > 5 * 1024 * 1024 || !bytes.AsSpan().StartsWith("%PDF-"u8))
            return false;
        var tail = bytes.AsSpan(Math.Max(0, bytes.Length - 1024));
        return tail.IndexOf("%%EOF"u8) >= 0;
    }

    // Server-generated paths prevent an integration payload from directing
    // the browser to a third-party file or choosing a local filesystem path.
    public Order Normalize() => this with
    {
        Items = Items.Select(i => i with { LineTotalKopecks = i.UnitPriceKopecks * i.Quantity }).ToArray(),
        Invoice = Invoice is null ? null : Invoice with
        {
            Filename = Number == Demo ? "invoice-demo.pdf" : $"invoice-{Number}.pdf",
            Url = $"/api/orders/{Number}/invoice"
        }
    };

    public bool CanReplace(Order next)
    {
        int step = Array.IndexOf(Stages, next.Stage) - Array.IndexOf(Stages, Stage);
        if (step is < 0 or > 1) return false;
        return Stage is not ("paid" or "shipped") ||
               (Payer == next.Payer && Invoice == next.Invoice && Items.SequenceEqual(next.Items));
    }

    public Order Preview(string stage)
    {
        if (stage == "selection") return this;
        if (stage == "received")
            return this with
            {
                Stage = stage, Invoice = null, PaymentStatus = "none", ProcessingNote = null,
                Items = Items.Select(i => i with
                {
                    Status = "pending", SupplierName = null, SupplierSku = null, ShippingEta = null,
                    UnitPriceKopecks = null, LineTotalKopecks = null
                }).ToArray()
            };

        return this with
        {
            Stage = stage, PaymentStatus = stage == "offer" ? "unpaid" : "paid", ProcessingNote = null,
            Items = Items.Select(i => i.Status == "pending" ? i with { Status = "unavailable" } : i).ToArray()
        };
    }
}
