using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Fixora.Manager.Application.Staff;
using Fixora.Shared.Contracts;
using Fixora.Shared.Infrastructure.Sms;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Fixora.Tests.Integration;

[CollectionDefinition("mechanic-invitation-sms", DisableParallelization = true)]
public sealed class MechanicInvitationSmsCollection;

/// <summary>Manager invites a mechanic: the code (and link, when the app is public) goes to the mechanic's phone by SMS.</summary>
[Collection("mechanic-invitation-sms")]
public sealed class MechanicInvitationSmsHttpTests
{
    private const string InvitationsUrl = "/api/v1/manager/mechanics/invitations";

    /// <summary>Stands in for Text.lk: keeps every SMS so the test can read it.</summary>
    private sealed class PhoneInbox(bool delivers = true, bool fail = false) : ISmsSender
    {
        public List<(string Phone, string Text)> Sent { get; } = [];
        public bool Delivers => delivers;
        public string MechanicAppUrl => "https://mechanic.example";
        public Task SendAsync(string phone, string text, CancellationToken ct = default)
        {
            if (fail) throw new Fixora.SharedKernel.AppException(503, "sms_failed", "Gateway down");
            Sent.Add((phone, text));
            return Task.CompletedTask;
        }
    }

    private static async Task<(WebApplicationFactory<Program> App, HttpClient Manager)> Start(FixoraFactory root, PhoneInbox inbox)
    {
        var app = root.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddSingleton<ISmsSender>(inbox)));
        var client = app.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/manager/auth/login", new StaffLoginRequest("manager@fixora.lk", "Fixora@123"));
        login.EnsureSuccessStatusCode();
        var tokens = (await login.Content.ReadFromJsonAsync<AuthTokens>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.AccessToken);
        return (app, client);
    }

    [Fact]
    public async Task Invite_sends_the_code_and_link_to_the_mechanics_phone()
    {
        await using var root = new FixoraFactory();
        var inbox = new PhoneInbox();
        var (app, manager) = await Start(root, inbox);
        await using var _ = app;

        var response = await manager.PostAsJsonAsync(InvitationsUrl, new CreateInvitationRequest("Nimal", "0771112233"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var invite = (await response.Content.ReadFromJsonAsync<InvitationDto>())!;

        Assert.Equal("sent", invite.Sms);
        var (phone, text) = Assert.Single(inbox.Sent);
        Assert.Equal("0771112233", phone);
        Assert.Contains(invite.Token, text);
        Assert.Contains("Nimal", text);
        Assert.Contains("https://mechanic.example/#/invite/accept?token=" + invite.Token, text);
    }

    [Fact]
    public async Task Invite_is_still_made_when_the_sms_fails_and_can_be_resent()
    {
        await using var root = new FixoraFactory();
        var (app, manager) = await Start(root, new PhoneInbox(fail: true));
        await using var _ = app;

        var invite = (await (await manager.PostAsJsonAsync(InvitationsUrl, new CreateInvitationRequest("Nimal", "0771112233")))
            .EnsureSuccessStatusCode().Content.ReadFromJsonAsync<InvitationDto>())!;
        Assert.StartsWith("failed:", invite.Sms);
        Assert.Equal("Pending", invite.Status);

        var resend = await manager.PostAsync($"{InvitationsUrl}/{invite.Id}/sms", null);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, resend.StatusCode);
    }

    [Fact]
    public async Task Without_an_sms_gateway_the_invite_says_off_and_resend_is_refused()
    {
        await using var root = new FixoraFactory();
        var (app, manager) = await Start(root, new PhoneInbox(delivers: false));
        await using var _ = app;

        var invite = (await (await manager.PostAsJsonAsync(InvitationsUrl, new CreateInvitationRequest("Nimal", "0771112233")))
            .EnsureSuccessStatusCode().Content.ReadFromJsonAsync<InvitationDto>())!;
        Assert.Equal("off", invite.Sms);

        var resend = await manager.PostAsync($"{InvitationsUrl}/{invite.Id}/sms", null);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, resend.StatusCode);
    }

    [Fact]
    public async Task Resend_works_for_a_pending_invite_only()
    {
        await using var root = new FixoraFactory();
        var inbox = new PhoneInbox();
        var (app, manager) = await Start(root, inbox);
        await using var _ = app;

        var invite = (await (await manager.PostAsJsonAsync(InvitationsUrl, new CreateInvitationRequest("Nimal", "0771112233")))
            .EnsureSuccessStatusCode().Content.ReadFromJsonAsync<InvitationDto>())!;
        var resend = await manager.PostAsync($"{InvitationsUrl}/{invite.Id}/sms", null);
        Assert.Equal(HttpStatusCode.OK, resend.StatusCode);
        Assert.Equal(2, inbox.Sent.Count);

        (await manager.DeleteAsync($"{InvitationsUrl}/{invite.Id}")).EnsureSuccessStatusCode();
        var afterRevoke = await manager.PostAsync($"{InvitationsUrl}/{invite.Id}/sms", null);
        Assert.Equal(HttpStatusCode.Conflict, afterRevoke.StatusCode);
    }

    [Theory]
    [InlineData("0771234567", "94771234567")]
    [InlineData("+94 77 123 4567", "94771234567")]
    [InlineData("94771234567", "94771234567")]
    [InlineData("771234567", "94771234567")]
    [InlineData("0112345678", null)]
    [InlineData("12345", null)]
    public void Sri_Lankan_mobile_numbers_are_sent_in_international_form(string input, string? expected)
        => Assert.Equal(expected, TextLkSmsSender.ToInternational(input));
}
