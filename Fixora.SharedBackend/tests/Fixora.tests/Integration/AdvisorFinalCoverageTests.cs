using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Globalization;
using Fixora.Manager.Application.Advisor;
using Fixora.Manager.Application.Common;
using Fixora.Manager.Domain;
using Fixora.Manager.Infrastructure.Ai;
using Fixora.Shared.Contracts;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;

namespace Fixora.Tests.Integration;

[Collection("advisor-briefing-http")]
public sealed class AdvisorFinalCoverageTests
{
    private const string Base = "/api/v1/manager/advisor";

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public async Task Confidence_floor_filters_low_sample_insights(int count)
    {
        await using var factory = new FixoraFactory();
        using var manager = await factory.Manager();

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<IManagerDb>();

            foreach (var invoice in db.Invoices.ToList())
                invoice.Status = InvoiceStatus.Paid;

            db.Insights.RemoveRange(db.Insights.ToList());
            db.DetectorSettings.RemoveRange(db.DetectorSettings.ToList());

            for (var i = 0; i < count; i++)
            {
                db.Invoices.Add(new Invoice
                {
                    JobCardId = Guid.NewGuid(),
                    CustomerId = Guid.NewGuid(),
                    Number = $"NID-CONFIDENCE-{i}",
                    Subtotal = 1000000m / count,
                    Total = 1000000m / count,
                    Status = InvoiceStatus.Unpaid,
                    IssuedAt = DateTime.UtcNow.AddDays(-30)
                });
            }

            await db.SaveChangesAsync(default);
        }

        var metrics = (await manager.GetFromJsonAsync<WeeklyMetrics>(
            $"{Base}/metrics"))!;

        Assert.Equal(count, metrics.UnpaidInvoices);
        Assert.Equal(1000000m, metrics.UnpaidAmount);

        Assert.NotNull(AdvisorDetectors.UnpaidInvoice(metrics));

        using var response = await manager.PostAsync(
            $"{Base}/run", null);

        response.EnsureSuccessStatusCode();

        var briefing = (await response.Content
            .ReadFromJsonAsync<BriefingDto>())!;

        if (count == 1)
        {
            Assert.DoesNotContain(briefing.Insights,
                i => i.Detector == "UnpaidInvoice");
        }
        else
        {
            var insight = Assert.Single(briefing.Insights, i => i.Detector == "UnpaidInvoice");

            Assert.Equal(2, insight.SampleSize);
        }
    }

    [Theory]
    [InlineData(429)]
    [InlineData(503)]
    public async Task Gemini_http_failure_returns_grounded_fallback(int status)
    {
        await using var factory = new FixoraFactory();

        var handler = new FailedGeminiHandler(status);
        using var providerHttp = new HttpClient(handler);

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Ai:GeminiApiKey"] = "NID-test-only-fake-key",
                ["Ai:GeminiEndpoint"] = "https://gemini.invalid/models"
            })
            .Build();

        await using var host = factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IAdvisorAi>();
                services.AddSingleton<IAdvisorAi>(
                    new GeminiAdvisorAi(
                        providerHttp,
                        config,
                        NullLogger<GeminiAdvisorAi>.Instance));
            }));

        using var manager = host.CreateClient();

        using var login = await manager.PostAsJsonAsync(
            "/api/v1/manager/auth/login",
            new
            {
                email = "manager@fixora.lk",
                password = "Fixora@123"
            });

        login.EnsureSuccessStatusCode();

        var tokens = (await login.Content
            .ReadFromJsonAsync<AuthTokens>())!;

        manager.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue(
                "Bearer", tokens.AccessToken);

        var metrics = (await manager.GetFromJsonAsync<WeeklyMetrics>(
            $"{Base}/metrics"))!;

        using var response = await manager.PostAsJsonAsync(
            $"{Base}/chat",
            new ChatRequest("What is this week revenue?"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var answer = (await response.Content
            .ReadFromJsonAsync<ChatAnswer>())!;

        Assert.Equal(1, handler.Calls);
        Assert.Equal("revenue", answer.Intent);

        Assert.Equal(
            metrics.RevenueThisWeek.ToString(
                "0", CultureInfo.InvariantCulture),
            answer.Numbers["thisWeek"]);

        Assert.Equal(
            metrics.RevenueFourWeekAvg.ToString(
                "0", CultureInfo.InvariantCulture),
            answer.Numbers["avg"]);
    }

    private sealed class FailedGeminiHandler(int status)
        : HttpMessageHandler
    {
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            Calls++;

            return Task.FromResult(
                new HttpResponseMessage((HttpStatusCode)status)
                {
                    Content = new StringContent(
                        "Simulated Gemini provider failure")
                });
        }
    }
}
