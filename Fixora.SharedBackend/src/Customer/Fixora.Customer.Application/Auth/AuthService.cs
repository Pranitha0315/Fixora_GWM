using System.Security.Cryptography;
using Fixora.Customer.Application.Common;
using Fixora.Customer.Domain;
using Fixora.Shared.Contracts;
using Fixora.Shared.Infrastructure.Sms;
using Fixora.SharedKernel;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Fixora.Customer.Application.Auth;

public sealed record RegisterRequest(string Name, string Email, string Phone, string Password);
public sealed record OtpSentResponse(string Email, DateTime ExpiresAt, string? DevCode);
public sealed record PhoneOtpSentResponse(string Phone, DateTime ExpiresAt, string? DevCode);
public sealed record VerifyOtpRequest(string Email, string Code);
public sealed record PhoneOtpRequest(string Phone);
public sealed record VerifyPhoneOtpRequest(string Phone, string Code);
public sealed record LoginRequest(string Email, string Password);
/// <summary>Send ONE of them: IdToken (phone, Google's web button) or AccessToken (web popup from our own button).</summary>
public sealed record GoogleLoginRequest(string? IdToken = null, string? AccessToken = null);
public sealed record ForgotPasswordRequest(string Email);
public sealed record ResetPasswordRequest(string Email, string Code, string NewPassword);
public sealed record ProfileDto(Guid Id, string Name, string Email, string Phone, string PreferredLanguage, int LoyaltyPoints);
public sealed record UpdateProfileRequest(string Name, string Phone, string PreferredLanguage);

/// <summary>Email OTP registration, password login, phone SMS OTP login, JWT + rotating refresh tokens (BR-SF-01).</summary>
public sealed class AuthService(
    ICustomerDb db,
    IPasswordService passwords,
    ITokenService tokens,
    IEmailSender email,
    ISmsSender sms,
    IOptions<CustomerOptions> options,
    IClock clock,
    IGoogleTokenVerifier google)
{
    private const string PhoneLoginPurpose = "phone-login";
    private readonly CustomerOptions _o = options.Value;

    public async Task<OtpSentResponse> RegisterAsync(RegisterRequest req, CancellationToken ct = default)
    {
        var mail = Normalize(req.Email);
        Guard.Against(string.IsNullOrWhiteSpace(req.Name), "Name is required.");
        Guard.Against(!mail.Contains('@'), "Enter a valid email.");
        Guard.Against((req.Password ?? "").Length < 8, "Password must be at least 8 characters.");

        var existing = await db.Customers.FirstOrDefaultAsync(c => c.Email == mail, ct);
        if (existing is { EmailVerified: true }) throw new ConflictException("email_taken", "An account with this email already exists. Log in instead.");
        if (existing is null)
        {
            existing = new CustomerAccount { Email = mail, CreatedAt = clock.UtcNow };
            db.Customers.Add(existing);
        }
        existing.Name = req.Name.Trim();
        existing.Phone = req.Phone?.Trim() ?? "";
        existing.PasswordHash = passwords.Hash(req.Password!);
        await db.SaveChangesAsync(ct);
        return await SendOtpAsync(mail, "register", ct);
    }

    public async Task<AuthTokens> VerifyOtpAsync(VerifyOtpRequest req, CancellationToken ct = default)
    {
        var mail = Normalize(req.Email);
        await ConsumeOtpAsync(mail, "register", req.Code, ct);
        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Email == mail, ct) ?? throw new NotFoundException("Account");
        customer.EmailVerified = true;
        await db.SaveChangesAsync(ct);
        return await tokens.IssueAsync(customer.Id, Roles.Customer, customer.Name, ct);
    }

    public async Task<OtpSentResponse> ResendOtpAsync(string emailAddress, CancellationToken ct = default)
    {
        var mail = Normalize(emailAddress);
        var customer = await db.Customers.AsNoTracking().FirstOrDefaultAsync(c => c.Email == mail, ct) ?? throw new NotFoundException("Account");
        if (customer.EmailVerified) throw new ConflictException("already_verified", "This email is already verified.");
        return await SendOtpAsync(mail, "register", ct);
    }

    public async Task<AuthTokens> LoginAsync(LoginRequest req, CancellationToken ct = default)
    {
        var mail = Normalize(req.Email);
        var customer = await db.Customers.AsNoTracking().FirstOrDefaultAsync(c => c.Email == mail, ct);
        if (customer is null || !passwords.Verify(customer.PasswordHash, req.Password ?? "")) throw new UnauthorizedAppException("Wrong email or password.");
        if (!customer.EmailVerified) throw new AppException(403, "email_not_verified", "Verify your email first. We sent you a code.");
        return await tokens.IssueAsync(customer.Id, Roles.Customer, customer.Name, ct);
    }

    /// <summary>
    /// Mobile login: SMS OTP only when the phone already belongs to a customer account
    /// (register / seed). Unregistered numbers do not get a code.
    /// </summary>
    public async Task<PhoneOtpSentResponse> SendPhoneLoginOtpAsync(PhoneOtpRequest req, CancellationToken ct = default)
    {
        var phone = RequireSriLankanMobile(req.Phone);
        var customer = await FindByPhoneAsync(phone, ct);
        if (customer is null)
            throw new AppException(404, "phone_not_registered", "This phone number is not registered. Create an account first.");

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("000000");
        var expires = clock.UtcNow.AddSeconds(_o.OtpSeconds);
        var old = await db.OtpChallenges.Where(o => o.Email == phone && o.Purpose == PhoneLoginPurpose && o.ConsumedAt == null).ToListAsync(ct);
        old.ForEach(o => o.ConsumedAt = clock.UtcNow);
        db.OtpChallenges.Add(new EmailOtpChallenge
        {
            Email = phone,
            Purpose = PhoneLoginPurpose,
            CodeHash = passwords.Hash(code),
            ExpiresAt = expires,
        });
        await db.SaveChangesAsync(ct);

        // Brand name in the body (Notify.lk delivery guidance). Avoid the bare word "OTP" with NotifyDEMO.
        var message =
            $"Please use the code {code} to verify your FIXORA account. It expires in {_o.OtpSeconds} seconds.";
        await sms.SendAsync(phone, message, ct);

        return new PhoneOtpSentResponse(phone, expires, _o.ExposeDevOtp && !sms.Delivers ? code : null);
    }

    /// <summary>Checks the SMS code and signs in an existing customer for that phone.</summary>
    public async Task<AuthTokens> VerifyPhoneLoginOtpAsync(VerifyPhoneOtpRequest req, CancellationToken ct = default)
    {
        var phone = RequireSriLankanMobile(req.Phone);
        await ConsumeOtpAsync(phone, PhoneLoginPurpose, req.Code, ct);

        var customer = await FindByPhoneAsync(phone, ct)
            ?? throw new AppException(404, "phone_not_registered", "This phone number is not registered. Create an account first.");

        return await tokens.IssueAsync(customer.Id, Roles.Customer, customer.Name, ct);
    }

    /// <summary>
    /// Google Sign-In. Google has already proved the email, so no OTP is needed:
    /// an existing account logs in, a new email gets a verified account on first use.
    /// </summary>
    public async Task<AuthTokens> GoogleLoginAsync(GoogleLoginRequest req, CancellationToken ct = default)
    {
        var g = !string.IsNullOrWhiteSpace(req.AccessToken)
            ? await google.VerifyAccessTokenAsync(req.AccessToken, ct)
            : await google.VerifyAsync(req.IdToken ?? "", ct);
        var mail = Normalize(g.Email);
        Guard.Against(!g.EmailVerified || !mail.Contains('@'), "This Google account has no verified email.");

        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Email == mail, ct);
        if (customer is null)
        {
            customer = new CustomerAccount
            {
                Email = mail,
                Name = string.IsNullOrWhiteSpace(g.Name) ? mail.Split('@')[0] : g.Name.Trim(),
                // No password yet: Google (or "Forgot password") is the only way in.
                PasswordHash = passwords.Hash(RandomSecret()),
                EmailVerified = true,
                CreatedAt = clock.UtcNow,
            };
            db.Customers.Add(customer);
        }
        else if (!customer.EmailVerified)
        {
            // An unverified sign-up was never proved. Drop its password so whoever
            // typed it cannot log in to the real owner's account.
            customer.PasswordHash = passwords.Hash(RandomSecret());
            customer.EmailVerified = true;
        }
        await db.SaveChangesAsync(ct);
        return await tokens.IssueAsync(customer.Id, Roles.Customer, customer.Name, ct);
    }

    private static string RandomSecret() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));

    public async Task<OtpSentResponse> ForgotPasswordAsync(ForgotPasswordRequest req, CancellationToken ct = default)
    {
        var mail = Normalize(req.Email);
        var exists = await db.Customers.AnyAsync(c => c.Email == mail, ct);
        // Same answer either way so the endpoint cannot be used to discover accounts.
        return exists ? await SendOtpAsync(mail, "reset", ct) : new OtpSentResponse(mail, clock.UtcNow.AddSeconds(_o.OtpSeconds), null);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest req, CancellationToken ct = default)
    {
        var mail = Normalize(req.Email);
        Guard.Against((req.NewPassword ?? "").Length < 8, "Password must be at least 8 characters.");
        await ConsumeOtpAsync(mail, "reset", req.Code, ct);
        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Email == mail, ct) ?? throw new NotFoundException("Account");
        customer.PasswordHash = passwords.Hash(req.NewPassword!);
        customer.EmailVerified = true;
        await db.SaveChangesAsync(ct);
    }

    public async Task<ProfileDto> GetProfileAsync(Guid customerId, CancellationToken ct = default)
    {
        var c = await db.Customers.AsNoTracking().FirstOrDefaultAsync(x => x.Id == customerId, ct) ?? throw new NotFoundException("Account");
        var points = await db.Loyalty.Where(l => l.CustomerId == customerId && (l.ExpiresAt == null || l.ExpiresAt > clock.UtcNow)).SumAsync(l => (int?)l.Points, ct) ?? 0;
        return new ProfileDto(c.Id, c.Name, c.Email, c.Phone, c.PreferredLanguage, points);
    }

    public async Task<ProfileDto> UpdateProfileAsync(Guid customerId, UpdateProfileRequest req, CancellationToken ct = default)
    {
        var c = await db.Customers.FirstOrDefaultAsync(x => x.Id == customerId, ct) ?? throw new NotFoundException("Account");
        Guard.Against(string.IsNullOrWhiteSpace(req.Name), "Name is required.");
        c.Name = req.Name.Trim();
        c.Phone = req.Phone?.Trim() ?? c.Phone;
        c.PreferredLanguage = req.PreferredLanguage is "ta" or "en" ? req.PreferredLanguage : c.PreferredLanguage;
        await db.SaveChangesAsync(ct);
        return await GetProfileAsync(customerId, ct);
    }

    private async Task<OtpSentResponse> SendOtpAsync(string mail, string purpose, CancellationToken ct)
    {
        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("000000");
        var expires = clock.UtcNow.AddSeconds(_o.OtpSeconds);
        var old = await db.OtpChallenges.Where(o => o.Email == mail && o.Purpose == purpose && o.ConsumedAt == null).ToListAsync(ct);
        old.ForEach(o => o.ConsumedAt = clock.UtcNow);
        db.OtpChallenges.Add(new EmailOtpChallenge { Email = mail, Purpose = purpose, CodeHash = passwords.Hash(code), ExpiresAt = expires });
        await db.SaveChangesAsync(ct);
        await email.SendAsync(mail, "Your FIXORA code",
            $"Your FIXORA verification code is {code}.\n\nIt expires in {_o.OtpSeconds} seconds (1.5 minutes). If you did not ask for it, ignore this email.\n\nFIXORA Car Care", ct);
        // Demo only: show the code on screen when no real email could carry it.
        return new OtpSentResponse(mail, expires, _o.ExposeDevOtp && !email.Delivers ? code : null);
    }

    private async Task ConsumeOtpAsync(string mail, string purpose, string code, CancellationToken ct)
    {
        var otp = await db.OtpChallenges.Where(o => o.Email == mail && o.Purpose == purpose && o.ConsumedAt == null)
            .OrderByDescending(o => o.ExpiresAt).FirstOrDefaultAsync(ct);
        if (otp is null || !otp.IsUsable(clock.UtcNow)) throw new AppException(400, "otp_expired", "The code has expired. Ask for a new one.");
        otp.Attempts++;
        if (!passwords.Verify(otp.CodeHash, (code ?? "").Trim()))
        {
            await db.SaveChangesAsync(ct);
            throw new AppException(400, "otp_invalid", $"Wrong code. {EmailOtpChallenge.MaxAttempts - otp.Attempts} attempt(s) left.");
        }
        otp.ConsumedAt = clock.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    private static string Normalize(string? email) => (email ?? "").Trim().ToLowerInvariant();

    private static string RequireSriLankanMobile(string? phone) =>
        TextLkSmsSender.ToInternational(phone)
        ?? throw new ValidationException("Enter a Sri Lankan mobile number like 0771234567.");

    private async Task<CustomerAccount?> FindByPhoneAsync(string international, CancellationToken ct)
    {
        var customers = await db.Customers.AsNoTracking().Where(c => c.Phone != null && c.Phone != "").ToListAsync(ct);
        return customers.FirstOrDefault(c => TextLkSmsSender.ToInternational(c.Phone) == international);
    }
}
