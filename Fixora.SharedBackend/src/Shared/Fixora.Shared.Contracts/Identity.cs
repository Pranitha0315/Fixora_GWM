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
