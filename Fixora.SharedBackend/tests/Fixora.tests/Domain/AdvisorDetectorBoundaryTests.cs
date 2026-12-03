using Fixora.Manager.Application.Advisor;
using Fixora.Manager.Domain;

namespace Fixora.Tests.Domain;

public sealed class AdvisorDetectorBoundaryTests
{
    private static readonly WeeklyMetrics Empty = new(
        new DateOnly(2026, 11, 23), 100, 100, [], [], 0.1, [], 0, 0, 0, 0, 0, 0, 6000);

    [Fact]
    public void Empty_inputs_raise_no_insight()
        => Assert.Empty(AdvisorDetectors.RunAll(Empty, _ => 1m));

    [Theory]
    [InlineData(0.50, null)]
    [InlineData(0.51, InsightSeverity.Medium)]
    [InlineData(0.60, InsightSeverity.Medium)]
    [InlineData(0.61, InsightSeverity.High)]
    public void Idle_uses_strict_thresholds_and_reports_sample_days(double idle, InsightSeverity? severity)
        => Check(AdvisorDetectors.IdleSlot(Empty with { Slots = [new("Thursday", "2-5 PM", idle, 6, 4)] }),
            severity, "CreatePromo", 4);

    [Theory]
    [InlineData(1, 4, null)]
    [InlineData(2, 10, null)]
    [InlineData(2, 9, InsightSeverity.High)]
    public void Comebacks_require_two_returns_and_strictly_more_than_twice_the_garage_rate(
        int comebacks, int jobs, InsightSeverity? severity)
        => Check(AdvisorDetectors.ComebackSpike(Empty with
        {
            Comebacks = [new(Guid.NewGuid(), "Kumar", comebacks, jobs, ["Alignment"])],
        }), severity, "ReviewMechanic", jobs);

    [Theory]
    [InlineData(3, 2, null)]
    [InlineData(2, 1, null)]
    [InlineData(2, 2, InsightSeverity.Medium)]
    [InlineData(1.99, 2, InsightSeverity.High)]
    public void Stock_requires_two_jobs_and_under_three_days(double days, int jobs, InsightSeverity? severity)
        => Check(AdvisorDetectors.StockOut(Empty with
        {
            Stock = [new(Guid.NewGuid(), "Pads", 2, days, jobs, 100)],
        }), severity, "OrderParts", jobs);

    [Theory]
    [InlineData(85, null)]
    [InlineData(84, InsightSeverity.Medium)]
    [InlineData(75, InsightSeverity.Medium)]
    [InlineData(74, InsightSeverity.High)]
    public void Revenue_uses_strict_drop_and_severity_thresholds(int revenue, InsightSeverity? severity)
        => Check(AdvisorDetectors.RevenueDrop(Empty with { RevenueThisWeek = revenue }), severity, "ViewBreakdown", 4);

    [Theory]
    [InlineData(9, null)]
    [InlineData(10, InsightSeverity.Medium)]
    public void Churn_threshold_is_inclusive(int customers, InsightSeverity? severity)
        => Check(AdvisorDetectors.ChurnRisk(Empty with { ChurnRiskCustomers = customers }),
            severity, "OfferServicePlan", customers);

    [Theory]
    [InlineData(5, 50_000, 21, null)]
    [InlineData(5, 50_001, 21, InsightSeverity.Medium)]
    [InlineData(6, 50_000, 21, InsightSeverity.Medium)]
    [InlineData(6, 50_000, 22, InsightSeverity.High)]
    public void Invoice_count_and_amount_are_alternative_strict_thresholds(int count, int amount, int days, InsightSeverity? severity)
        => Check(AdvisorDetectors.UnpaidInvoice(Empty with { UnpaidInvoices = count, UnpaidAmount = amount, MaxUnpaidDays = days }),
            severity, "SendReminder", count);

    [Theory]
    [InlineData(4, 2, null)]
    [InlineData(5, 1, null)]
    [InlineData(5, 2, InsightSeverity.Low)]
    public void No_show_requires_a_minimum_sample_and_strictly_more_than_twenty_percent(
        int appointments, int noShows, InsightSeverity? severity)
        => Check(AdvisorDetectors.NoShow(Empty with { AppointmentsLast4Weeks = appointments, NoShowsLast4Weeks = noShows }),
            severity, "EnableDeposit", appointments);

    private static void Check(InsightDraft? insight, InsightSeverity? severity, string action, int sampleSize)
    {
        if (severity is null)
        {
            Assert.Null(insight);
            return;
        }

        Assert.NotNull(insight);
        Assert.Equal(severity.Value, insight.Severity);
        Assert.Equal(action, insight.ActionType);
        Assert.Equal(sampleSize, insight.SampleSize);
        Assert.NotEmpty(insight.Evidence);
    }
}
