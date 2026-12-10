using System.Collections.Concurrent;
using System.Security.Cryptography;
using Fixora.Customer.Contracts;
using Fixora.Manager.Application.Common;
using Fixora.Manager.Contracts;
using Fixora.Manager.Domain;
using Fixora.Mechanic.Contracts;
using Fixora.Shared.Contracts;
using Fixora.SharedKernel;
using Microsoft.EntityFrameworkCore;

namespace Fixora.Manager.Application.Staff;

public sealed record StaffLoginRequest(string Email, string Password);
public sealed record StaffForgotPasswordRequest(string Email);
public sealed record StaffResetPasswordRequest(string Email, string Code, string NewPassword);
/// <param name="DevCode">Demo only (no mail server): the code, so the viva can run without email.</param>
public sealed record StaffCodeSentResponse(string Email, DateTime ExpiresAt, string? DevCode);

/// <summary>
/// Password-reset codes for staff, kept in memory for 10 minutes (hashed, 5 tries).
/// No database table: a backend restart only means asking for a new code.
/// </summary>
public sealed class StaffResetCodes
{
    public sealed class Entry
    {
        public string CodeHash = "";
        public DateTime ExpiresAt;
        public DateTime SentAt;
        public int Attempts;
    }

    public ConcurrentDictionary<string, Entry> Items { get; } = new(StringComparer.Ordinal);
}
public sealed record CreateInvitationRequest(string Name, string Phone);
/// <param name="Sms">After create / resend: "sent", "off" (no SMS gateway set up) or "failed: reason". Null in lists.</param>
public sealed record InvitationDto(Guid Id, string Name, string Phone, string EmployeeCode, string Token, string Link, DateTime ExpiresAt, string Status, string? Sms = null);
public sealed record WorkshopSettingsDto(string Name, string Phone, string EmergencyPhone, string Address, string OpenTime, string CloseTime,
    int SlotMinutes, int CancelCutoffHours, int EtaShiftNotifyMinutes, bool LoyaltyEnabled, decimal LoyaltyPercent, decimal LoyaltyCapRupees,
    /// <summary>VAT as a percent of (subtotal − loyalty), e.g. 15 for 15%.</summary>
    decimal VatPercent);
public sealed record BayDto(Guid Id, string Name, bool Active);
public sealed record ServiceUpsert(string Name, string Category, int StandardMinutes, decimal BasePrice, bool Active);
public sealed record DashboardDto(int TodayBookings, int PendingBookings, int ActiveJobs, int ProposalsToReview, int ApprovalsToRelease,
    int ChangeRequestsToReview, int OpenSos, int LowStockParts, int UnpaidInvoices, decimal RevenueThisWeek, decimal RevenueLastWeek, decimal PlatformEarningsThisMonth);

public sealed class StaffAuthService(IManagerDb db, IPasswordService passwords, ITokenService tokens, IMailer mailer, StaffResetCodes codes, IClock clock)
{
    public const int CodeMinutes = 10;
    public const int MaxAttempts = 5;

    public async Task<AuthTokens> LoginAsync(StaffLoginRequest req, CancellationToken ct = default)
    {
        var email = (req.Email ?? "").Trim().ToLowerInvariant();
        var staff = await db.Staff.FirstOrDefaultAsync(s => s.Email == email, ct);
        if (staff is null || !passwords.Verify(staff.PasswordHash, req.Password ?? "")) throw new UnauthorizedAppException();
        return await tokens.IssueAsync(staff.Id, staff.Role, staff.Name, ct);
    }

    /// <summary>
    /// Forgot password (owner or manager): emails a 6-digit code. The answer is the same whether
    /// or not the email belongs to staff, so this endpoint cannot be used to find accounts.
    /// </summary>
    public async Task<StaffCodeSentResponse> ForgotPasswordAsync(StaffForgotPasswordRequest req, CancellationToken ct = default)
    {
        var email = (req.Email ?? "").Trim().ToLowerInvariant();
        var now = clock.UtcNow;
        var staff = await db.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.Email == email, ct);
        if (staff is null) return new StaffCodeSentResponse(email, now.AddMinutes(CodeMinutes), null);

        // A code sent in the last 30 seconds is still on its way: do not send another one.
        // (Demo mode always makes a fresh code, because the screen is the only place to read it.)
        if (!mailer.ShowCodesForDemo && codes.Items.TryGetValue(email, out var recent) && recent.SentAt > now.AddSeconds(-30))
            return new StaffCodeSentResponse(email, recent.ExpiresAt, null);

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("000000");
        var entry = new StaffResetCodes.Entry { CodeHash = passwords.Hash(code), ExpiresAt = now.AddMinutes(CodeMinutes), SentAt = now };
        codes.Items[email] = entry;
        await mailer.SendAsync(staff.Email, "Your FIXORA password reset code",
            $"Hi {staff.Name},\n\nYour FIXORA password reset code is {code}. It expires in {CodeMinutes} minutes.\n\n" +
            "If you did not ask for this, ignore this email. Your password stays the same.\n\nFIXORA Workshop Portal", ct);
        return new StaffCodeSentResponse(email, entry.ExpiresAt, mailer.ShowCodesForDemo ? code : null);
    }

    /// <summary>Checks the code (5 tries), sets the new password and signs the account out everywhere.</summary>
    public async Task ResetPasswordAsync(StaffResetPasswordRequest req, CancellationToken ct = default)
    {
        var email = (req.Email ?? "").Trim().ToLowerInvariant();
        Guard.Against((req.NewPassword ?? "").Length < 8, "Password must be at least 8 characters.");
        if (!codes.Items.TryGetValue(email, out var entry) || entry.ExpiresAt <= clock.UtcNow)
            throw new AppException(400, "otp_expired", "The code has expired. Ask for a new one.");

        if (!passwords.Verify(entry.CodeHash, (req.Code ?? "").Trim()))
        {
            var left = MaxAttempts - Interlocked.Increment(ref entry.Attempts);
            if (left <= 0)
            {
                codes.Items.TryRemove(email, out _);
                throw new AppException(400, "otp_locked", "Too many wrong codes. Ask for a new one.");
            }
            throw new AppException(400, "otp_invalid", $"Wrong code. {left} attempt(s) left.");
        }

        var staff = await db.Staff.FirstOrDefaultAsync(s => s.Email == email, ct)
            ?? throw new AppException(400, "otp_expired", "The code has expired. Ask for a new one.");
        staff.PasswordHash = passwords.Hash(req.NewPassword!);
        await db.SaveChangesAsync(ct);
        codes.Items.TryRemove(email, out _);
        await tokens.RevokeAllAsync(staff.Id, ct);
    }
}

/// <summary>
/// Manager-issued 7-day mechanic invitations.
/// Uses the same <see cref="ISmsSender"/> as customer mobile-login (Notify.lk when configured).
/// Reserves an EMP-xxx login id when the invite is created so SMS can carry both codes.
/// </summary>
public sealed class InvitationService(IManagerDb db, IClock clock, IMechanicDirectory mechanics, ISmsSender? sms = null) : IInvitationGateway
{
    public const int ValidDays = 7;

    public async Task<InvitationDto> CreateAsync(Guid staffId, CreateInvitationRequest req, CancellationToken ct = default)
    {
        Guard.Against(string.IsNullOrWhiteSpace(req.Name) || string.IsNullOrWhiteSpace(req.Phone), "Name and phone are required.");
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(5)); // 10 hex chars, easy to read out
        var employeeCode = await NextEmployeeCodeAsync(ct);
        var inv = new MechanicInvitation
        {
            Name = req.Name.Trim(),
            Phone = req.Phone.Trim(),
            Token = token,
            EmployeeCode = employeeCode,
            CreatedBy = staffId,
            CreatedAt = clock.UtcNow,
            ExpiresAt = clock.UtcNow.AddDays(ValidDays),
        };
        db.Invitations.Add(inv);
        await db.SaveChangesAsync(ct);
        // The invite is made even if the SMS fails; the manager can resend or share the code.
        return ToDto(inv) with { Sms = await TrySendSmsAsync(inv, ct) };
    }

    /// <summary>Sends the invitation SMS again (pending invitations only).</summary>
    public async Task<InvitationDto> ResendSmsAsync(Guid id, CancellationToken ct = default)
    {
        var inv = await db.Invitations.FirstOrDefaultAsync(i => i.Id == id, ct) ?? throw new NotFoundException("Invitation");
        var dto = ToDto(inv);
        if (dto.Status != "Pending") throw new ConflictException("invite_not_pending", "Only a pending invitation can be sent again.");
        if (sms is null || !sms.Delivers) throw new AppException(503, "sms_off", "SMS is not set up on the server. Share the code with the mechanic yourself.");
        await sms.SendAsync(inv.Phone, SmsText(inv), ct);
        return dto with { Sms = "sent" };
    }

    private async Task<string> TrySendSmsAsync(MechanicInvitation inv, CancellationToken ct)
    {
        if (sms is null || !sms.Delivers) return "off";
        try
        {
            await sms.SendAsync(inv.Phone, SmsText(inv), ct);
            return "sent";
        }
        catch (AppException e)
        {
            return "failed: " + e.Message;
        }
    }

    /// <summary>
    /// Short Notify.lk-friendly invite body (same gateway as customer mobile login).
    /// Includes invite code + reserved EMP id.
    /// </summary>
    private string SmsText(MechanicInvitation inv)
    {
        var link = string.IsNullOrEmpty(sms?.MechanicAppUrl)
            ? ""
            : $" Open {sms.MechanicAppUrl}/#/invite/accept?token={inv.Token}";
        return $"FIXORA: Hi {inv.Name}, join as mechanic. Invite code {inv.Token}, EMP ID {inv.EmployeeCode}. Valid {ValidDays} days.{link}";
    }

    public async Task<IReadOnlyList<InvitationDto>> ListAsync(CancellationToken ct = default)
        => (await db.Invitations.AsNoTracking().OrderByDescending(i => i.CreatedAt).ToListAsync(ct)).Select(ToDto).ToList();

    public async Task RevokeAsync(Guid id, CancellationToken ct = default)
    {
        var inv = await db.Invitations.FirstOrDefaultAsync(i => i.Id == id, ct) ?? throw new NotFoundException("Invitation");
        inv.RevokedAt = clock.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    public async Task<InvitationInfo?> FindValidAsync(string token, CancellationToken ct = default)
    {
        var t = (token ?? "").Trim().ToUpperInvariant();
        var inv = await db.Invitations.AsNoTracking().FirstOrDefaultAsync(i => i.Token == t, ct);
        return inv is not null && inv.IsValid(clock.UtcNow)
            ? new InvitationInfo(inv.Id, inv.Name, inv.Phone, inv.EmployeeCode, inv.ExpiresAt)
            : null;
    }

    public async Task MarkAcceptedAsync(Guid invitationId, Guid mechanicId, CancellationToken ct = default)
    {
        var inv = await db.Invitations.FirstAsync(i => i.Id == invitationId, ct);
        inv.AcceptedAt = clock.UtcNow;
        inv.MechanicId = mechanicId;
        await db.SaveChangesAsync(ct);
    }

    private async Task<string> NextEmployeeCodeAsync(CancellationToken ct)
    {
        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var m in await mechanics.ListAsync(ct))
            if (!string.IsNullOrWhiteSpace(m.EmployeeCode)) used.Add(m.EmployeeCode.Trim());

        var reserved = await db.Invitations.AsNoTracking()
            .Where(i => i.RevokedAt == null && i.AcceptedAt == null && i.EmployeeCode != "")
            .Select(i => i.EmployeeCode)
            .ToListAsync(ct);
        foreach (var code in reserved) used.Add(code.Trim());

        for (var n = 1; n < 1000; n++)
        {
            var candidate = $"EMP-{n:000}";
            if (!used.Contains(candidate)) return candidate;
        }
        throw new AppException(500, "emp_codes_exhausted", "No free employee IDs left. Ask an admin to free a code.");
    }

    private InvitationDto ToDto(MechanicInvitation i) => new(i.Id, i.Name, i.Phone, i.EmployeeCode, i.Token, $"fixorarev://join?token={i.Token}", i.ExpiresAt,
        i.AcceptedAt is not null ? "Accepted" : i.RevokedAt is not null ? "Revoked" : i.ExpiresAt <= clock.UtcNow ? "Expired" : "Pending");
}

public sealed class WorkshopSettingsService(IManagerDb db)
{
    public async Task<WorkshopSettingsDto> GetAsync(CancellationToken ct = default) => ToDto(await db.Workshops.AsNoTracking().FirstAsync(ct));

    public async Task<WorkshopSettingsDto> UpdateAsync(WorkshopSettingsDto req, CancellationToken ct = default)
    {
        var w = await db.Workshops.FirstAsync(ct);
        var validHours = TimeOnly.TryParse(req.OpenTime, out var open) & TimeOnly.TryParse(req.CloseTime, out var close);
        Guard.Against(!validHours || close <= open, "Opening hours are not valid.");
        Guard.Against(req.LoyaltyPercent is < 0 or > 20, "Loyalty percentage must be between 0 and 20.");
        w.Name = req.Name; w.Phone = req.Phone; w.EmergencyPhone = req.EmergencyPhone; w.Address = req.Address;
        w.OpenTime = open; w.CloseTime = close; w.SlotMinutes = Math.Clamp(req.SlotMinutes, 15, 240);
        w.CancelCutoffHours = Math.Clamp(req.CancelCutoffHours, 0, 72); w.EtaShiftNotifyMinutes = Math.Clamp(req.EtaShiftNotifyMinutes, 5, 120);
        w.LoyaltyEnabled = req.LoyaltyEnabled; w.LoyaltyPercent = req.LoyaltyPercent; w.LoyaltyCapRupees = Math.Max(0, req.LoyaltyCapRupees);
        Guard.Against(req.VatPercent is < 0 or > 30, "VAT must be between 0 and 30%.");
        w.VatRate = Math.Round(req.VatPercent / 100m, 4);
        await db.SaveChangesAsync(ct);
        return ToDto(w);
    }

    public async Task<IReadOnlyList<BayDto>> BaysAsync(CancellationToken ct = default)
        => await db.Bays.AsNoTracking().OrderBy(b => b.SortOrder).Select(b => new BayDto(b.Id, b.Name, b.Active)).ToListAsync(ct);

    public async Task<IReadOnlyList<ServiceDto>> ServicesAsync(bool includeInactive, CancellationToken ct = default)
        => await db.Services.AsNoTracking().Where(s => includeInactive || s.Active).OrderBy(s => s.Category).ThenBy(s => s.Name)
            .Select(s => new ServiceDto(s.Id, s.Name, s.Category, s.StandardMinutes, s.BasePrice, s.Active)).ToListAsync(ct);

    public async Task<ServiceDto> UpsertServiceAsync(Guid? id, ServiceUpsert req, CancellationToken ct = default)
    {
        Guard.Against(string.IsNullOrWhiteSpace(req.Name) || req.StandardMinutes <= 0, "Name and duration are required.");
        ServiceItem s;
        if (id is null) { s = new ServiceItem(); db.Services.Add(s); }
        else s = await db.Services.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Service");
        s.Name = req.Name; s.Category = req.Category; s.StandardMinutes = req.StandardMinutes; s.BasePrice = req.BasePrice; s.Active = req.Active;
        await db.SaveChangesAsync(ct);
        return new ServiceDto(s.Id, s.Name, s.Category, s.StandardMinutes, s.BasePrice, s.Active);
    }

    public static WorkshopSettingsDto ToDto(Workshop w) => new(w.Name, w.Phone, w.EmergencyPhone, w.Address, w.OpenTime.ToString("HH:mm"), w.CloseTime.ToString("HH:mm"),
        w.SlotMinutes, w.CancelCutoffHours, w.EtaShiftNotifyMinutes, w.LoyaltyEnabled, w.LoyaltyPercent, w.LoyaltyCapRupees,
        Math.Round(w.VatRate * 100m, 2));
}

public sealed class DashboardService(IManagerDb db, ISosOperations sos, IClock clock)
{
    public async Task<DashboardDto> GetAsync(CancellationToken ct = default)
    {
        var now = clock.UtcNow;
        var today = now.Date;
        var weekStart = today.AddDays(-7);
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var openSos = (await sos.ListAsync(true, ct)).Count;
        return new DashboardDto(
            await db.Appointments.CountAsync(a => a.SlotStart >= today && a.SlotStart < today.AddDays(1) && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.Declined, ct),
            await db.Appointments.CountAsync(a => a.Status == AppointmentStatus.Requested, ct),
            await db.JobCards.CountAsync(j => j.Status != JobStatus.Completed && j.Status != JobStatus.Closed, ct),
            await db.Proposals.CountAsync(p => p.Status == ProposalStatus.PendingManagerReview, ct),
            await db.Proposals.CountAsync(p => p.Status == ProposalStatus.CustomerResponded, ct),
            await db.ChangeRequests.CountAsync(c => c.Status == ChangeRequestStatus.PendingManagerReview, ct),
            openSos,
            await db.Parts.CountAsync(p => p.Quantity <= p.ReorderLevel, ct),
            await db.Invoices.CountAsync(i => i.Status == InvoiceStatus.Unpaid, ct),
            await db.Invoices.Where(i => i.Status == InvoiceStatus.Paid && i.PaidAt >= weekStart).SumAsync(i => (decimal?)i.Total, ct) ?? 0,
            await db.Invoices.Where(i => i.Status == InvoiceStatus.Paid && i.PaidAt >= weekStart.AddDays(-7) && i.PaidAt < weekStart).SumAsync(i => (decimal?)i.Total, ct) ?? 0,
            await db.Earnings.Where(e => e.At >= monthStart).SumAsync(e => (decimal?)e.Amount, ct) ?? 0);
    }
}

public sealed record MechanicRosterDto(Guid Id, string Name, string Phone, string EmployeeCode, bool OnDuty, int ActiveJobs);

public sealed class MechanicRosterService(IManagerDb db, IMechanicDirectory mechanics)
{
    public async Task<IReadOnlyList<MechanicRosterDto>> ListAsync(CancellationToken ct = default)
    {
        var list = await mechanics.ListAsync(ct);
        var counts = await db.JobCards.AsNoTracking().Where(j => j.MechanicId != null && j.Status != JobStatus.Completed && j.Status != JobStatus.Closed)
            .GroupBy(j => j.MechanicId!.Value).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        return list.Where(m => m.Active).Select(m => new MechanicRosterDto(m.Id, m.Name, m.Phone, m.EmployeeCode, m.OnDuty, counts.GetValueOrDefault(m.Id))).ToList();
    }
}
