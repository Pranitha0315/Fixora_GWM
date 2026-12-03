using System.Net;
using System.Net.Http.Json;
using System.Globalization;
using Fixora.Manager.Application.Advisor;
using Fixora.Manager.Application.Common;
using Fixora.Manager.Domain;
using Microsoft.Extensions.DependencyInjection;
using Fixora.Shared.Contracts;
using Fixora.Shared.Infrastructure.Seeding;

namespace Fixora.Tests.Integration;

/// <summary>
/// Serializes this suite: FixoraFactory configures InMemory via process-wide env vars,
/// so parallel hosts can collide on Database__InMemoryName during seed.
/// </summary>
[CollectionDefinition("advisor-briefing-http", DisableParallelization = true)]
public sealed class AdvisorBriefingHttpCollection;

/// <summary>
/// FX13-D12-NID-1 (+ light D12-NID-2 chat) tests-only: metrics, weekly run → briefing,
/// insight act/feedback, grounded chat. Does not edit THA AdvisorService/Detectors production.
/// </summary>
[Collection("advisor-briefing-http")]
public sealed class AdvisorBriefingHttpTests
{
    private const string Base = "/api/v1/manager/advisor";
    private static readonly string[] KnownDetectors =
    {
        "IdleSlot", "ComebackSpike", "StockOut", "RevenueDrop", "ChurnRisk", "UnpaidInvoice", "NoShow"
    };

    private static FixoraFactory NewFactory() => new();

    [Fact]
    public async Task Metrics_returns_week_slots_and_seeded_stock_risk()
    {
        await using var factory = NewFactory();
        var manager = await factory.Manager();

        var response = await manager.GetAsync($"{Base}/metrics");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var metrics = (await response.Content.ReadFromJsonAsync<WeeklyMetrics>())!;

        Assert.True(metrics.WeekStart != default);
        Assert.NotEmpty(metrics.Slots);
        Assert.Contains(metrics.Stock, s => s.PartId == DemoIds.PartBrakePads && s.Quantity == 2);
        Assert.True(metrics.AverageJobValue > 0);
    }

    [Fact]
    public async Task Run_weekly_produces_briefing_with_known_detectors()
    {
        await using var factory = NewFactory();
        var manager = await factory.Manager();

        var run = await manager.PostAsync($"{Base}/run", null);
        Assert.Equal(HttpStatusCode.OK, run.StatusCode);
        var briefing = (await run.Content.ReadFromJsonAsync<BriefingDto>())!;

        Assert.False(string.IsNullOrWhiteSpace(briefing.Summary));
        Assert.False(string.IsNullOrWhiteSpace(briefing.SummaryTa));
        Assert.NotEmpty(briefing.Insights);
        Assert.True(briefing.Insights.Count <= 5);
        Assert.All(briefing.Insights, i =>
        {
            Assert.Contains(i.Detector, KnownDetectors);
            Assert.Equal("Open", i.Status);
            Assert.False(string.IsNullOrWhiteSpace(i.Title));
            Assert.False(string.IsNullOrWhiteSpace(i.ActionType));
            Assert.True(i.SampleSize >= 2);
        });

        var get = await manager.GetFromJsonAsync<BriefingDto>($"{Base}/briefing");
        Assert.Equal(briefing.WeekStart, get!.WeekStart);
        Assert.Equal(briefing.Insights.Count, get.Insights.Count);
    }

    [Fact]
    public async Task Act_on_open_insight_then_blocks_second_act()
    {
        await using var factory = NewFactory();
        var manager = await factory.Manager();
        var briefing = (await (await manager.PostAsync($"{Base}/run", null))
            .EnsureSuccessStatusCode()
            .Content.ReadFromJsonAsync<BriefingDto>())!;

        var insight = briefing.Insights.FirstOrDefault(i => i.ActionType is "OrderParts" or "CreatePromo")
            ?? briefing.Insights[0];

        var act = await manager.PostAsJsonAsync(
            $"{Base}/insights/{insight.Id}/act",
            new AdvisorActRequest(Quantity: 6, Dealer: "Jaffna Auto Parts", DiscountPercent: 15, PromoCode: null, Message: null));
        Assert.Equal(HttpStatusCode.OK, act.StatusCode);
        var result = (await act.Content.ReadFromJsonAsync<AdvisorActResult>())!;
        Assert.Equal(insight.ActionType, result.ActionType);
        Assert.False(string.IsNullOrWhiteSpace(result.Result));
        Assert.NotEqual(Guid.Empty, result.ActionId);

        var after = (await manager.GetFromJsonAsync<BriefingDto>($"{Base}/briefing"))!;
        Assert.Equal("Actioned", after.Insights.Single(i => i.Id == insight.Id).Status);

        var again = await manager.PostAsJsonAsync(
            $"{Base}/insights/{insight.Id}/act",
            new AdvisorActRequest(null, null, null, null, null));
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        var error = (await again.Content.ReadFromJsonAsync<ApiErrorResponse>())!;
        Assert.Equal("insight_closed", error.Code);
    }

    [Fact]
    public async Task Negative_feedback_dismisses_insight()
    {
        await using var factory = NewFactory();
        var manager = await factory.Manager();
        var briefing = (await (await manager.PostAsync($"{Base}/run", null))
            .EnsureSuccessStatusCode()
            .Content.ReadFromJsonAsync<BriefingDto>())!;
        var insight = briefing.Insights[0];

        var feedback = await manager.PostAsJsonAsync(
            $"{Base}/insights/{insight.Id}/feedback",
            new { vote = -1 });
        Assert.Equal(HttpStatusCode.NoContent, feedback.StatusCode);

        var after = (await manager.GetFromJsonAsync<BriefingDto>($"{Base}/briefing"))!;
        var updated = after.Insights.Single(i => i.Id == insight.Id);
        Assert.Equal(-1, updated.Feedback);
        Assert.Equal("Dismissed", updated.Status);
    }

    [Fact]
    public async Task Chat_answers_revenue_stock_and_unknown_grounded()
    {
        await using var factory = NewFactory();
        var manager = await factory.Manager();

        var revenue = await manager.PostAsJsonAsync($"{Base}/chat", new ChatRequest("What is this week revenue?"));
        Assert.Equal(HttpStatusCode.OK, revenue.StatusCode);
        var revenueAnswer = (await revenue.Content.ReadFromJsonAsync<ChatAnswer>())!;
        Assert.Equal("revenue", revenueAnswer.Intent);
        Assert.Contains("This week Rs", revenueAnswer.Answer);
        var metrics = (await manager.GetFromJsonAsync<WeeklyMetrics>($"{Base}/metrics"))!;
        Assert.Equal(metrics.RevenueThisWeek.ToString("0", CultureInfo.InvariantCulture), revenueAnswer.Numbers["thisWeek"]);
        Assert.Equal(metrics.RevenueFourWeekAvg.ToString("0", CultureInfo.InvariantCulture), revenueAnswer.Numbers["avg"]);

        var stock = await manager.PostAsJsonAsync($"{Base}/chat", new ChatRequest("stock pads"));
        Assert.Equal(HttpStatusCode.OK, stock.StatusCode);
        var stockAnswer = (await stock.Content.ReadFromJsonAsync<ChatAnswer>())!;
        Assert.Equal("stock", stockAnswer.Intent);
        Assert.Contains("brake", stockAnswer.Answer, StringComparison.OrdinalIgnoreCase);

        var unknown = await manager.PostAsJsonAsync($"{Base}/chat", new ChatRequest("tell me a joke"));
        Assert.Equal(HttpStatusCode.OK, unknown.StatusCode);
        var unknownAnswer = (await unknown.Content.ReadFromJsonAsync<ChatAnswer>())!;
        Assert.Equal("unknown", unknownAnswer.Intent);
    }

    [Theory]
    [InlineData("OrderParts")]
    [InlineData("CreatePromo")]
    public async Task Real_action_records_one_linked_entity_and_one_stable_demo_outcome(string actionType)
    {
        await using var factory = NewFactory();
        using var manager = await factory.Manager();
        using var mechanic = await factory.Mechanic();
        using var customer = await factory.Customer();
        using var anonymous = factory.CreateClient();
        var insight = new AdvisorInsight
        {
            WeekStart = DateOnly.FromDateTime(DateTime.UtcNow),
            Detector = actionType == "OrderParts" ? "StockOut" : "IdleSlot",
            ActionType = actionType,
            Title = "Advisor action test",
            Narrative = "Seeded action for the integration test",
            EvidenceJson = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, string>
            {
                ["partId"] = DemoIds.PartBrakePads.ToString(),
                ["day"] = "Thursday",
            }),
            SampleSize = 4,
            CreatedAt = DateTime.UtcNow,
        };
        using (var setup = factory.Services.CreateScope())
        {
            var db = setup.ServiceProvider.GetRequiredService<IManagerDb>();
            db.Insights.Add(insight);
            await db.SaveChangesAsync();
        }

        var url = $"{Base}/insights/{insight.Id}/act";
        var request = new AdvisorActRequest(8, "Test dealer", 20, "NID20", "Demo campaign");
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync(url, request)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await mechanic.PostAsJsonAsync(url, request)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await customer.PostAsJsonAsync(url, request)).StatusCode);

        var response = (await manager.PostAsJsonAsync(url, request)).EnsureSuccessStatusCode();
        var action = (await response.Content.ReadFromJsonAsync<AdvisorActResult>())!;
        Assert.Equal(actionType, action.ActionType);
        Assert.Equal(HttpStatusCode.Conflict, (await manager.PostAsJsonAsync(url, request)).StatusCode);

        for (var attempt = 0; attempt < 2; attempt++)
        {
            var simulated = (await manager.PostAsync($"{Base}/simulate-next-week", null)).EnsureSuccessStatusCode();
            var briefing = (await simulated.Content.ReadFromJsonAsync<BriefingDto>())!;
            var outcome = Assert.Single(briefing.LastWeekOutcomes, o => o.ActionId == action.ActionId);
            Assert.False(string.IsNullOrWhiteSpace(outcome.OutcomeLabel));
            Assert.Equal(actionType == "OrderParts" ? 8m : 48_200m, outcome.OutcomeValue);
        }

        using var scope = factory.Services.CreateScope();
        var check = scope.ServiceProvider.GetRequiredService<IManagerDb>();
        var saved = Assert.Single(check.AdvisorActions.Where(a => a.InsightId == insight.Id));
        Assert.Equal(action.ActionId, saved.Id);
        Assert.Equal(DemoIds.Manager, saved.CreatedBy);
        Assert.Equal(InsightStatus.Actioned, check.Insights.Single(i => i.Id == insight.Id).Status);
        if (actionType == "OrderParts")
        {
            var order = Assert.Single(check.PartsOrders.Where(o => o.InsightId == insight.Id));
            Assert.Equal(order.Id, saved.LinkedEntityId);
            Assert.Equal(PartsOrderStatus.Delivered, order.Status);
            Assert.Equal(10, check.Parts.Single(part => part.Id == DemoIds.PartBrakePads).Quantity);
        }
        else
        {
            var campaign = Assert.Single(check.Campaigns.Where(c => c.InsightId == insight.Id));
            Assert.Equal(campaign.Id, saved.LinkedEntityId);
            Assert.Equal("NID20", campaign.PromoCode);
            Assert.Single(check.Earnings.Where(e => e.Kind == "PromoCommission" && e.Reference.Contains("NID20")));
        }
    }

    [Fact]
    public async Task Anonymous_metrics_returns_unauthorized()
    {
        await using var factory = NewFactory();
        var client = factory.CreateClient();

        var response = await client.GetAsync($"{Base}/metrics");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Customer_cannot_run_or_simulate_advisor()
    {
        await using var factory = NewFactory();
        var kavitha = await factory.Customer();

        Assert.Equal(HttpStatusCode.Forbidden, (await kavitha.PostAsync($"{Base}/run", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await kavitha.PostAsync($"{Base}/simulate-next-week", null)).StatusCode);
    }

    [Fact]
    public async Task Mechanic_cannot_run_or_simulate_advisor()
    {
        await using var factory = NewFactory();
        var ravi = await factory.Mechanic();

        Assert.Equal(HttpStatusCode.Forbidden, (await ravi.PostAsync($"{Base}/run", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await ravi.PostAsync($"{Base}/simulate-next-week", null)).StatusCode);
    }

    [Fact]
    public async Task Anonymous_run_and_simulate_return_unauthorized()
    {
        await using var factory = NewFactory();
        var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync($"{Base}/run", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync($"{Base}/simulate-next-week", null)).StatusCode);
    }

    [Fact]
    public async Task Customer_and_mechanic_cannot_chat_advisor()
    {
        await using var factory = NewFactory();
        var kavitha = await factory.Customer();
        var ravi = await factory.Mechanic();
        var body = new ChatRequest("What is this week revenue?");

        Assert.Equal(HttpStatusCode.Forbidden,
            (await kavitha.PostAsJsonAsync($"{Base}/chat", body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await ravi.PostAsJsonAsync($"{Base}/chat", body)).StatusCode);
    }

    [Fact]
    public async Task Anonymous_chat_returns_unauthorized()
    {
        await using var factory = NewFactory();
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync(
            $"{Base}/chat",
            new ChatRequest("What is this week revenue?"));
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Customer_and_mechanic_cannot_read_advisor_briefing_or_metrics()
    {
        await using var factory = NewFactory();
        var kavitha = await factory.Customer();
        var ravi = await factory.Mechanic();

        Assert.Equal(HttpStatusCode.Forbidden, (await kavitha.GetAsync($"{Base}/briefing")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await kavitha.GetAsync($"{Base}/metrics")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await ravi.GetAsync($"{Base}/briefing")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await ravi.GetAsync($"{Base}/metrics")).StatusCode);
    }

    [Fact]
    public async Task Anonymous_briefing_returns_unauthorized()
    {
        await using var factory = NewFactory();
        var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync($"{Base}/briefing")).StatusCode);
    }
}
