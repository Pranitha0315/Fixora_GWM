using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Fixora.Customer.Application.Auth;
using Fixora.Shared.Contracts;
using Fixora.SharedKernel;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Fixora.Tests.Integration;

[CollectionDefinition("customer-google-login", DisableParallelization = true)]
public sealed class CustomerGoogleLoginCollection;

/// <summary>Customer "Continue with Google": POST /api/v1/customer/auth/google with a Google ID token.</summary>
[Collection("customer-google-login")]
public sealed class CustomerGoogleLoginHttpTests
{
    /// <summary>Stands in for Google. Token format: "ok|email|name" or "unverified|email|name"; anything else is forged.</summary>
    private sealed class FakeGoogle : IGoogleTokenVerifier
    {
        public Task<GoogleIdentity> VerifyAsync(string idToken, CancellationToken ct = default)
        {
            var p = (idToken ?? "").Split('|');
            if (p.Length != 3 || p[0] is not ("ok" or "unverified")) throw new UnauthorizedAppException("Google sign-in failed. Try again.");
            return Task.FromResult(new GoogleIdentity("sub-" + p[1], p[1], p[0] == "ok", p[2]));
        }

        // Access tokens use the same fake format, with an "at:" prefix.
        public Task<GoogleIdentity> VerifyAccessTokenAsync(string accessToken, CancellationToken ct = default)
            => accessToken.StartsWith("at:", StringComparison.Ordinal)
                ? VerifyAsync(accessToken[3..], ct)
                : throw new UnauthorizedAppException("Google sign-in failed. Try again.");
    }

    private static WebApplicationFactory<Program> WithFakeGoogle(FixoraFactory root)
        => root.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<IGoogleTokenVerifier, FakeGoogle>()));

    private static Task<HttpResponseMessage> Google(HttpClient client, string token)
        => client.PostAsJsonAsync("/api/v1/customer/auth/google", new GoogleLoginRequest(token));

    [Fact]
    public async Task First_google_login_creates_a_verified_customer_and_later_logins_reuse_it()
    {
        await using var root = new FixoraFactory();
        await using var factory = WithFakeGoogle(root);
        var client = factory.CreateClient();
        var email = $"g.{Guid.NewGuid():N}@gmail.com";

        var first = await Google(client, $"ok|{email}|Nila Raj");
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var tokens = (await first.Content.ReadFromJsonAsync<AuthTokens>())!;
        Assert.Equal(Roles.Customer, tokens.Role);
        Assert.Equal("Nila Raj", tokens.Name);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.AccessToken);
        var profile = (await client.GetFromJsonAsync<ProfileDto>("/api/v1/customer/profile"))!;
        Assert.Equal(email, profile.Email);
        client.DefaultRequestHeaders.Authorization = null;

        var again = (await (await Google(client, $"ok|{email.ToUpperInvariant()}|Nila Raj")).Content.ReadFromJsonAsync<AuthTokens>())!;
        Assert.Equal(tokens.UserId, again.UserId);

        // No password was set, so a password login cannot open the Google account.
        var pwd = await client.PostAsJsonAsync("/api/v1/customer/auth/login", new LoginRequest(email, "Fixora@123"));
        Assert.Equal(HttpStatusCode.Unauthorized, pwd.StatusCode);
    }

    [Fact]
    public async Task Google_login_with_an_existing_email_opens_the_same_account()
    {
        await using var root = new FixoraFactory();
        await using var factory = WithFakeGoogle(root);
        var client = factory.CreateClient();

        var byPassword = await client.PostAsJsonAsync("/api/v1/customer/auth/login", new LoginRequest("kavitha@fixora.lk", "Fixora@123"));
        var expected = (await byPassword.Content.ReadFromJsonAsync<AuthTokens>())!.UserId;

        var byGoogle = await Google(client, "ok|kavitha@fixora.lk|Kavitha G");
        Assert.Equal(HttpStatusCode.OK, byGoogle.StatusCode);
        Assert.Equal(expected, (await byGoogle.Content.ReadFromJsonAsync<AuthTokens>())!.UserId);
    }

    [Fact]
    public async Task Web_popup_access_token_logs_in_the_same_account_as_the_id_token()
    {
        await using var root = new FixoraFactory();
        await using var factory = WithFakeGoogle(root);
        var client = factory.CreateClient();
        var email = $"w.{Guid.NewGuid():N}@gmail.com";

        var byId = (await (await Google(client, $"ok|{email}|Web User")).Content.ReadFromJsonAsync<AuthTokens>())!;
        var byAccess = await client.PostAsJsonAsync("/api/v1/customer/auth/google", new GoogleLoginRequest(AccessToken: $"at:ok|{email}|Web User"));
        Assert.Equal(HttpStatusCode.OK, byAccess.StatusCode);
        Assert.Equal(byId.UserId, (await byAccess.Content.ReadFromJsonAsync<AuthTokens>())!.UserId);

        var forged = await client.PostAsJsonAsync("/api/v1/customer/auth/google", new GoogleLoginRequest(AccessToken: "ya29.someone-elses-token"));
        Assert.Equal(HttpStatusCode.Unauthorized, forged.StatusCode);
    }

    [Fact]
    public async Task Forged_tokens_and_unverified_google_emails_are_refused()
    {
        await using var root = new FixoraFactory();
        await using var factory = WithFakeGoogle(root);
        var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await Google(client, "not-a-google-token")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Google(client, $"unverified|u.{Guid.NewGuid():N}@gmail.com|X")).StatusCode);
    }

    [Fact]
    public async Task Google_login_takes_over_an_unverified_signup_and_kills_its_password()
    {
        await using var root = new FixoraFactory();
        await using var factory = WithFakeGoogle(root);
        var client = factory.CreateClient();
        var email = $"t.{Guid.NewGuid():N}@gmail.com";

        // Someone else started a sign-up with this email but never verified it.
        var register = await client.PostAsJsonAsync("/api/v1/customer/auth/register", new RegisterRequest("Not Owner", email, "+94770000000", "Intruder@123"));
        Assert.Equal(HttpStatusCode.OK, register.StatusCode);

        var google = await Google(client, $"ok|{email}|Real Owner");
        Assert.Equal(HttpStatusCode.OK, google.StatusCode);

        var intruder = await client.PostAsJsonAsync("/api/v1/customer/auth/login", new LoginRequest(email, "Intruder@123"));
        Assert.Equal(HttpStatusCode.Unauthorized, intruder.StatusCode);
    }
}
