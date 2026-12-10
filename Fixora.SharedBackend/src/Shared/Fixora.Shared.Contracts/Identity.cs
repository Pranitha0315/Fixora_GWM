namespace Fixora.Shared.Contracts;

/// <summary>The authenticated caller, read from JWT claims.</summary>
public interface ICurrentUser
{
    bool IsAuthenticated { get; }
    Guid UserId { get; }
    string Role { get; }
    string Name { get; }
}

public sealed record AuthTokens(string AccessToken, DateTime AccessTokenExpiresAt, string RefreshToken, DateTime RefreshTokenExpiresAt, Guid UserId, string Role, string Name);

public interface ITokenService
{
    /// <summary>Creates a short-lived JWT plus a rotating refresh token (stored hashed).</summary>
    Task<AuthTokens> IssueAsync(Guid userId, string role, string name, CancellationToken ct = default);

    /// <summary>Rotates a refresh token. Throws 401 when it is unknown, expired or revoked.</summary>
    Task<AuthTokens> RefreshAsync(string refreshToken, CancellationToken ct = default);

    Task RevokeAsync(string refreshToken, CancellationToken ct = default);

    /// <summary>Signs a user out everywhere (after a password reset). Default: nothing to revoke.</summary>
    Task RevokeAllAsync(Guid userId, CancellationToken ct = default) => Task.CompletedTask;
}

/// <summary>
/// Sends SMS for customer mobile-login codes and mechanic invitation codes.
/// Notify.lk / Text.lk when keys are set in Sms config; otherwise only logged.
/// </summary>
public interface ISmsSender
{
    /// <summary>True when an SMS gateway is set up, so a message really reaches the phone.</summary>
    bool Delivers { get; }

    /// <summary>Public address of the mechanic app for invite links; empty = the SMS carries only the code.</summary>
    string MechanicAppUrl { get; }

    /// <summary>Sends one SMS. Throws AppException 503 "sms_failed" when the gateway refuses it.</summary>
    Task SendAsync(string phone, string text, CancellationToken ct = default);
}

/// <summary>Sends emails such as one-time codes. Real SMTP when it is set up; otherwise only logged.</summary>
public interface IMailer
{
    /// <summary>True when a mail server is set up, so a code really reaches the inbox.</summary>
    bool Delivers { get; }

    /// <summary>Demo only (Email:DevShowCode, Development): screens may show the code as well as emailing it.</summary>
    bool ShowCodesForDemo { get; }

    Task SendAsync(string to, string subject, string textBody, CancellationToken ct = default);
}

/// <summary>A Google account, proved by a Google Sign-In ID token.</summary>
public sealed record GoogleIdentity(string Subject, string Email, bool EmailVerified, string Name);

/// <summary>Checks Google Sign-In tokens: issued by Google, for our client ID, not expired.</summary>
public interface IGoogleTokenVerifier
{
    /// <summary>ID token (phones, Google's own web button). Throws 401 when it is not valid for this app.</summary>
    Task<GoogleIdentity> VerifyAsync(string idToken, CancellationToken ct = default);

    /// <summary>Access token from the web popup (our own button). Google is asked who it belongs to. Throws 401 when not valid for this app.</summary>
    Task<GoogleIdentity> VerifyAccessTokenAsync(string accessToken, CancellationToken ct = default);
}

public interface IPasswordService
{
    string Hash(string secret);
    bool Verify(string hash, string secret);
}

public sealed record StoredMedia(string MediaRef, string ContentType, long Size);

/// <summary>Private media storage. Callers only ever receive short-lived signed URLs.</summary>
public interface IMediaStorage
{
    Task<StoredMedia> SaveAsync(Stream content, string contentType, string fileName, CancellationToken ct = default);
    string GetSignedUrl(string mediaRef, TimeSpan ttl);
}
