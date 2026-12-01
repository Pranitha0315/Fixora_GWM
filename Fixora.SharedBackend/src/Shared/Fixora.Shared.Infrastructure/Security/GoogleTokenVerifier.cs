using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using Fixora.Shared.Contracts;
using Fixora.SharedKernel;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Fixora.Shared.Infrastructure.Security;

public sealed class GoogleAuthOptions
{
    /// <summary>Web OAuth client ID from Google Cloud (fixora-gwms). Public, not a secret.</summary>
    public string ClientId { get; set; } = "";
}

/// <summary>
/// Verifies Google Sign-In ID tokens without an extra NuGet package: Google's public keys
/// (cached for 6 hours, fetched again when Google rotates them) + the normal JWT handler.
/// </summary>
public sealed class GoogleTokenVerifier(HttpClient http, IOptions<GoogleAuthOptions> options, IClock clock) : IGoogleTokenVerifier
{
    private const string CertsUrl = "https://www.googleapis.com/oauth2/v3/certs";
    private static readonly string[] Issuers = ["accounts.google.com", "https://accounts.google.com"];
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static IList<SecurityKey>? _keys;
    private static DateTime _keysExpireAt;

    public async Task<GoogleIdentity> VerifyAsync(string idToken, CancellationToken ct = default)
    {
        var clientId = options.Value.ClientId;
        if (string.IsNullOrWhiteSpace(clientId))
            throw new AppException(503, "google_not_configured", "Google sign-in is not set up on this server.");
        if (string.IsNullOrWhiteSpace(idToken)) throw new UnauthorizedAppException("Google sign-in failed. Try again.");

        var parameters = new TokenValidationParameters
        {
            ValidIssuers = Issuers,
            ValidAudience = clientId,
            IssuerSigningKeys = await KeysAsync(refresh: false, ct),
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateIssuerSigningKey = true,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(2),
        };
        var handler = new JsonWebTokenHandler();
        var result = await handler.ValidateTokenAsync(idToken, parameters);
        if (!result.IsValid && result.Exception is SecurityTokenSignatureKeyNotFoundException)
        {
            parameters.IssuerSigningKeys = await KeysAsync(refresh: true, ct);
            result = await handler.ValidateTokenAsync(idToken, parameters);
        }
        if (!result.IsValid) throw new UnauthorizedAppException("Google sign-in failed. Try again.");

        string Claim(string type) => result.Claims.TryGetValue(type, out var v)
            ? Convert.ToString(v, CultureInfo.InvariantCulture) ?? "" : "";

        return new GoogleIdentity(
            Subject: Claim("sub"),
            Email: Claim("email"),
            EmailVerified: string.Equals(Claim("email_verified"), "true", StringComparison.OrdinalIgnoreCase),
            Name: Claim("name"));
    }

    public async Task<GoogleIdentity> VerifyAccessTokenAsync(string accessToken, CancellationToken ct = default)
    {
        var clientId = options.Value.ClientId;
        if (string.IsNullOrWhiteSpace(clientId))
            throw new AppException(503, "google_not_configured", "Google sign-in is not set up on this server.");
        if (string.IsNullOrWhiteSpace(accessToken)) throw new UnauthorizedAppException("Google sign-in failed. Try again.");

        // 1. Was this token issued to OUR app? (A token from another app must never log in here.)
        using var info = await GetJsonAsync($"https://oauth2.googleapis.com/tokeninfo?access_token={Uri.EscapeDataString(accessToken)}", null, ct)
            ?? throw new UnauthorizedAppException("Google sign-in failed. Try again.");
        var aud = Text(info.RootElement, "aud");
        var azp = Text(info.RootElement, "azp");
        if (aud != clientId && azp != clientId) throw new UnauthorizedAppException("Google sign-in failed. Try again.");
        var email = Text(info.RootElement, "email");
        var verified = string.Equals(Text(info.RootElement, "email_verified"), "true", StringComparison.OrdinalIgnoreCase);
        var sub = Text(info.RootElement, "sub");

        // 2. The display name (best effort; the email alone is enough to log in).
        var name = "";
        using (var me = await GetJsonAsync("https://openidconnect.googleapis.com/v1/userinfo", accessToken, ct))
            if (me is not null) name = Text(me.RootElement, "name");

        return new GoogleIdentity(sub, email, verified, name);
    }

    private async Task<JsonDocument?> GetJsonAsync(string url, string? bearer, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        if (bearer is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        HttpResponseMessage res;
        try { res = await http.SendAsync(req, ct); }
        catch (HttpRequestException)
        {
            throw new AppException(503, "google_unreachable", "Could not reach Google. Check the internet connection and try again.");
        }
        using (res)
        {
            if (!res.IsSuccessStatusCode) return null;
            return JsonDocument.Parse(await res.Content.ReadAsStringAsync(ct));
        }
    }

    private static string Text(JsonElement e, string name) => e.TryGetProperty(name, out var v)
        ? v.ValueKind switch { JsonValueKind.String => v.GetString() ?? "", JsonValueKind.True => "true", JsonValueKind.False => "false", _ => v.ToString() }
        : "";

    private async Task<IList<SecurityKey>> KeysAsync(bool refresh, CancellationToken ct)
    {
        if (!refresh && _keys is not null && _keysExpireAt > clock.UtcNow) return _keys;
        await Gate.WaitAsync(ct);
        try
        {
            if (!refresh && _keys is not null && _keysExpireAt > clock.UtcNow) return _keys;
            string json;
            try { json = await http.GetStringAsync(CertsUrl, ct); }
            catch (HttpRequestException)
            {
                if (_keys is not null) return _keys;
                throw new AppException(503, "google_unreachable", "Could not reach Google. Check the internet connection and try again.");
            }
            _keys = new JsonWebKeySet(json).GetSigningKeys();
            _keysExpireAt = clock.UtcNow.AddHours(6);
            return _keys;
        }
        finally { Gate.Release(); }
    }
}
