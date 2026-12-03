using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Fixora.Manager.Application.Staff;
using Fixora.Shared.Contracts;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Fixora.Tests.Integration;

[CollectionDefinition("staff-password-reset", DisableParallelization = true)]
public sealed class StaffPasswordResetCollection;

/// <summary>Owner / manager "Forgot password": emailed 6-digit code, 5 tries, then a new password.</summary>
[Collection("staff-password-reset")]
public sealed class StaffPasswordResetHttpTests
{
    /// <summary>Stands in for Gmail: keeps every email so the test can read the code.</summary>
    private sealed class InboxMailer : IMailer
    {
        public List<(string To, string Subject, string Body)> Sent { get; } = [];
        public bool Delivers => true;
        public bool ShowCodesForDemo => false;
        public Task SendAsync(string to, string subject, string textBody, CancellationToken ct = default)
        {
            Sent.Add((to, subject, textBody));
            return Task.CompletedTask;
        }
        public string LastCode() => Regex.Match(Sent[^1].Body, @"\b\d{6}\b").Value;
    }

    private static (WebApplicationFactory<Program> App, InboxMailer Inbox) Start(FixoraFactory root)
    {
        var inbox = new InboxMailer();
        var app = root.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<IMailer>(inbox)));
        return (app, inbox);
    }

    [Fact]
    public async Task Emailed_code_resets_the_password_and_the_old_one_stops_working()
    {
        await using var root = new FixoraFactory();
        var (app, inbox) = Start(root);
        await using var _ = app;
        var client = app.CreateClient();

        var sent = await client.PostAsJsonAsync("/api/v1/manager/auth/forgot-password", new StaffForgotPasswordRequest("Manager@Fixora.lk"));
        Assert.Equal(HttpStatusCode.OK, sent.StatusCode);
        var body = (await sent.Content.ReadFromJsonAsync<StaffCodeSentResponse>())!;
        Assert.Null(body.DevCode);                      // real email: never on screen
        Assert.Equal("manager@fixora.lk", Assert.Single(inbox.Sent).To);

        var reset = await client.PostAsJsonAsync("/api/v1/manager/auth/reset-password",
            new StaffResetPasswordRequest("manager@fixora.lk", inbox.LastCode(), "NewPass@2026"));
        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);

        var oldLogin = await client.PostAsJsonAsync("/api/v1/manager/auth/login", new StaffLoginRequest("manager@fixora.lk", "Fixora@123"));
        Assert.Equal(HttpStatusCode.Unauthorized, oldLogin.StatusCode);
        var newLogin = await client.PostAsJsonAsync("/api/v1/manager/auth/login", new StaffLoginRequest("manager@fixora.lk", "NewPass@2026"));
        Assert.Equal(HttpStatusCode.OK, newLogin.StatusCode);

        // The code works only once.
        var again = await client.PostAsJsonAsync("/api/v1/manager/auth/reset-password",
            new StaffResetPasswordRequest("manager@fixora.lk", inbox.LastCode(), "Another@2026"));
        Assert.Equal(HttpStatusCode.BadRequest, again.StatusCode);
    }

    [Fact]
    public async Task Unknown_email_gets_the_same_answer_and_no_email()
    {
        await using var root = new FixoraFactory();
        var (app, inbox) = Start(root);
        await using var _ = app;
        var client = app.CreateClient();

        var res = await client.PostAsJsonAsync("/api/v1/manager/auth/forgot-password", new StaffForgotPasswordRequest("nobody@fixora.lk"));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Null((await res.Content.ReadFromJsonAsync<StaffCodeSentResponse>())!.DevCode);
        Assert.Empty(inbox.Sent);
    }

    [Fact]
    public async Task Five_wrong_codes_lock_the_code_and_short_passwords_are_refused()
    {
        await using var root = new FixoraFactory();
        var (app, inbox) = Start(root);
        await using var _ = app;
        var client = app.CreateClient();
        await client.PostAsJsonAsync("/api/v1/manager/auth/forgot-password", new StaffForgotPasswordRequest("owner@fixora.lk"));
        var code = inbox.LastCode();
        var wrong = code == "000000" ? "111111" : "000000";

        var shortPw = await client.PostAsJsonAsync("/api/v1/manager/auth/reset-password", new StaffResetPasswordRequest("owner@fixora.lk", code, "short"));
        Assert.Equal(HttpStatusCode.BadRequest, shortPw.StatusCode);

        for (var i = 0; i < StaffAuthService.MaxAttempts; i++)
        {
            var bad = await client.PostAsJsonAsync("/api/v1/manager/auth/reset-password", new StaffResetPasswordRequest("owner@fixora.lk", wrong, "Owner@2026x"));
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        }

        // Locked: even the right code no longer works.
        var right = await client.PostAsJsonAsync("/api/v1/manager/auth/reset-password", new StaffResetPasswordRequest("owner@fixora.lk", code, "Owner@2026x"));
        Assert.Equal(HttpStatusCode.BadRequest, right.StatusCode);
    }
}
