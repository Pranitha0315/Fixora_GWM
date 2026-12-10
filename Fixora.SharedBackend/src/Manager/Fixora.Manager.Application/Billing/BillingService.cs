using Fixora.Customer.Contracts;
using Fixora.Manager.Application.Common;
using Fixora.Manager.Contracts;
using Fixora.Manager.Domain;
using Fixora.Shared.Contracts;
using Fixora.SharedKernel;
using Microsoft.EntityFrameworkCore;

namespace Fixora.Manager.Application.Billing;

public sealed record RecordPaymentRequest(string Method, string? Reference);

/// <summary>
/// Invoice from the booked service plus released (customer-approved) items.
/// Rejected parts never appear. Tax (workshop VatRate) is applied at issue time — before Pay Now.
/// Loyalty: points are earned only by safe driving (DriveSense); they are spent only
/// when the customer chose "use my points" on the booking, capped by the owner's % and rupee cap.
/// </summary>
public sealed class BillingService(IManagerDb db, ICustomerDirectory customers, INotificationService notifier, IClock clock)
{
    public async Task<InvoiceDto> CreateInvoiceForJobAsync(Guid jobId, CancellationToken ct = default)
    {
        var existing = await db.Invoices.Include(i => i.Lines).FirstOrDefaultAsync(i => i.JobCardId == jobId, ct);
        if (existing is not null) return WorkshopReadModel.Invoice(existing);

        var job = await db.JobCards.FirstAsync(j => j.Id == jobId, ct);
        var workshop = await db.Workshops.AsNoTracking().FirstAsync(ct);
        var now = clock.UtcNow;
        var invoice = new Invoice { JobCardId = job.Id, CustomerId = job.CustomerId, IssuedAt = now, Number = await JobNumbers.NextInvoiceNumberAsync(db, now, ct) };

        var customerWantsLoyalty = false;
        if (job.AppointmentId is { } apptId)
        {
            var appt = await db.Appointments.AsNoTracking().FirstOrDefaultAsync(a => a.Id == apptId, ct);
            customerWantsLoyalty = appt?.UseLoyaltyPoints == true;
            var service = appt is null ? null : await db.Services.AsNoTracking().FirstOrDefaultAsync(s => s.Id == appt.ServiceId, ct);
            if (service is not null)
                invoice.Lines.Add(new InvoiceLine { InvoiceId = invoice.Id, Description = service.Name, Qty = 1, UnitPrice = service.BasePrice, Amount = service.BasePrice });
        }
        var released = await db.RepairItems.AsNoTracking().Where(i => i.JobCardId == job.Id && i.Status == RepairItemStatus.Released).ToListAsync(ct);
        foreach (var i in released)
            invoice.Lines.Add(new InvoiceLine { InvoiceId = invoice.Id, Description = i.Title, Qty = i.Qty, UnitPrice = i.UnitPrice, Amount = i.Amount });

        invoice.Subtotal = invoice.Lines.Sum(l => l.Amount);
        if (customerWantsLoyalty && workshop.LoyaltyEnabled && job.CustomerId != Guid.Empty && invoice.Subtotal > 0)
        {
            var redemption = await customers.RedeemForInvoiceAsync(job.CustomerId, invoice.Subtotal, workshop.LoyaltyPercent, workshop.LoyaltyCapRupees, invoice.Number, ct);
            invoice.LoyaltyDiscount = redemption.DiscountRupees;
        }
        invoice.Tax = Math.Round((invoice.Subtotal - invoice.LoyaltyDiscount) * workshop.VatRate, 2);
        invoice.Total = invoice.Subtotal - invoice.LoyaltyDiscount + invoice.Tax;
        db.Invoices.Add(invoice);
        await db.SaveChangesAsync(ct);

        if (job.CustomerId != Guid.Empty)
            await notifier.NotifyAsync(new NotificationMessage(NotificationTypes.InvoiceIssued, "Invoice ready",
                    $"{invoice.Number} · Rs {invoice.Total:N0}" + (invoice.LoyaltyDiscount > 0 ? $" (loyalty discount Rs {invoice.LoyaltyDiscount:N0})" : ""),
                    "invoice", invoice.Id, job.Id), new[] { Recipient.User(Roles.Customer, job.CustomerId) }, ct);
        return WorkshopReadModel.Invoice(invoice);
    }

    public async Task<InvoiceDto> RecordPaymentAsync(Guid staffId, Guid invoiceId, RecordPaymentRequest req, CancellationToken ct = default)
    {
        var invoice = await db.Invoices.Include(i => i.Lines).FirstOrDefaultAsync(i => i.Id == invoiceId, ct) ?? throw new NotFoundException("Invoice");
        invoice.RecordPayment(req.Method, req.Reference, staffId, clock.UtcNow);
        return await AfterPaymentAsync(invoice, req.Method == "Cash" ? "cash" : "bank transfer", notifyStaff: false, ct);
    }

    private static readonly string[] CardBrands = { "Visa", "Mastercard", "Amex", "Card" };

    /// <summary>
    /// The customer pays their own invoice in the app with their saved card. Test mode: nothing is charged;
    /// only the brand and last four digits arrive here. Another customer's invoice reads as not found.
    /// </summary>
    public async Task<InvoiceDto> PayByCardAsync(Guid customerId, Guid invoiceId, CardPaymentRequest req, CancellationToken ct = default)
    {
        var brand = CardBrands.FirstOrDefault(b => string.Equals(b, req.Brand?.Trim(), StringComparison.OrdinalIgnoreCase));
        if (brand is null) throw new ValidationException("Card type must be Visa, Mastercard or Amex.");
        var last4 = req.Last4?.Trim() ?? "";
        if (last4.Length != 4 || !last4.All(char.IsAsciiDigit)) throw new ValidationException("Send only the last four digits of the card.");

        var invoice = await db.Invoices.Include(i => i.Lines)
            .FirstOrDefaultAsync(i => i.Id == invoiceId && i.CustomerId == customerId, ct) ?? throw new NotFoundException("Invoice");
        invoice.RecordCardPayment(brand, last4, clock.UtcNow);
        return await AfterPaymentAsync(invoice, $"{brand} card \u2022\u2022\u2022\u2022 {last4}", notifyStaff: true, ct);
    }

    private async Task<InvoiceDto> AfterPaymentAsync(Invoice invoice, string paidBy, bool notifyStaff, CancellationToken ct)
    {
        var job = await db.JobCards.FirstAsync(j => j.Id == invoice.JobCardId, ct);
        if (job.Status == JobStatus.Completed) job.Status = JobStatus.Closed;
        await db.SaveChangesAsync(ct);

        if (invoice.CustomerId != Guid.Empty)
        {
            await notifier.NotifyAsync(new NotificationMessage(NotificationTypes.PaymentRecorded, "Payment received",
                $"{invoice.Number}: Rs {invoice.Total:N0} by {paidBy}. Thank you!", "invoice", invoice.Id, job.Id),
                new[] { Recipient.User(Roles.Customer, invoice.CustomerId) }, ct);
        }
        if (notifyStaff)
        {
            await notifier.NotifyAsync(new NotificationMessage(NotificationTypes.PaymentRecorded, "Customer paid in the app",
                $"{invoice.Number}: Rs {invoice.Total:N0} by {paidBy} ({job.Number}).", "invoice", invoice.Id, job.Id),
                new[] { Recipient.AllStaff() }, ct);
        }
        await notifier.PublishAsync(RealtimeEvents.JobUpdated, new { jobId = job.Id, status = job.Status.ToString() }, new[] { RealtimeGroups.Staff }, ct);
        return WorkshopReadModel.Invoice(invoice);
    }

    public async Task<IReadOnlyList<InvoiceDto>> ListAsync(Guid? customerId, string? status, CancellationToken ct = default)
    {
        var q = db.Invoices.Include(i => i.Lines).AsNoTracking();
        if (customerId is { } c) q = q.Where(i => i.CustomerId == c);
        if (Enum.TryParse<InvoiceStatus>(status, true, out var s)) q = q.Where(i => i.Status == s);
        return (await q.OrderByDescending(i => i.IssuedAt).Take(200).ToListAsync(ct)).Select(WorkshopReadModel.Invoice).ToList();
    }
}
