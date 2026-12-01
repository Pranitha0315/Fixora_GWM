using Fixora.Customer.Application.Common;
using Fixora.Customer.Application.DriveSense;
using Fixora.Customer.Contracts;
using Fixora.Customer.Domain;
using Fixora.Manager.Contracts;
using Fixora.Shared.Contracts;
using Fixora.Shared.Infrastructure.Seeding;
using Fixora.SharedKernel;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Fixora.Tests.Integration;

[Collection("drivesense-suggestion-http")]
public sealed class DriveSenseWeeklyRewardTests
{
    private sealed record FixedClock(DateTime UtcNow) : IClock;

    [Theory]
    [InlineData(79, 25, 0)]
    [InlineData(80, 19, 0)]
    [InlineData(80, 20, 1)]
    [InlineData(90, 20, 2)]
    public async Task Weekly_reward_uses_score_distance_and_one_ledger_entry_per_vehicle_week(
        int score, int distance, int multiplier)
    {
        await using var factory = new FixoraFactory();
        using var scope = factory.Services.CreateScope();
        var services = scope.ServiceProvider;
        var db = services.GetRequiredService<ICustomerDb>();
        var now = new DateTime(2026, 12, 2, 10, 0, 0, DateTimeKind.Utc);
        var vehicle = new Vehicle { CustomerId = DemoIds.CustomerKavitha, RegistrationNo = "WEEKLY-TEST",
            Make = "Toyota", Model = "Vitz", DriveSenseOptIn = true, Type = VehicleType.Car };
        db.Vehicles.Add(vehicle);
        db.Trips.Add(new Trip { VehicleId = vehicle.Id, CustomerId = vehicle.CustomerId,
            Score = score, DistanceKm = distance, Confidence = .95, StartedAt = now, UploadedAt = now });
        await db.SaveChangesAsync(default);

        var worker = new DriveSenseService(db, services.GetRequiredService<INotificationService>(),
            services.GetRequiredService<IWorkshopGateway>(), services.GetRequiredService<IOptions<CustomerOptions>>(), new FixedClock(now));
        await worker.RunWeeklyAsync();
        await worker.RunWeeklyAsync();

        var week = DriveSenseService.WeekOf(now);
        var weekly = Assert.Single(db.WearProfiles.Where(x => x.VehicleId == vehicle.Id && x.WeekStart == week));
        Assert.Equal(score, weekly.DriveScore);
        var awards = db.Loyalty.Where(x => x.Source == $"drivescore:{week:yyyy-MM-dd}:{vehicle.Id}").ToList();
        if (multiplier == 0)
        {
            Assert.Empty(awards);
            return;
        }
        var award = Assert.Single(awards);
        Assert.Equal(vehicle.CustomerId, award.CustomerId);
        Assert.Equal(multiplier * services.GetRequiredService<IOptions<CustomerOptions>>().Value.LoyaltyPointsPerScoreWeek, award.Points);
        Assert.Equal(award.CreatedAt.AddMonths(6), award.ExpiresAt);
    }

    [Fact]
    public async Task Invoice_reward_is_capped_and_debits_only_the_receiving_customer()
    {
        await using var factory = new FixoraFactory();
        using var scope = factory.Services.CreateScope();
        var services = scope.ServiceProvider;
        var db = services.GetRequiredService<ICustomerDb>();
        db.Loyalty.Add(new LoyaltyEntry { CustomerId = DemoIds.CustomerKavitha, Points = 10_000, Source = "cap-fixture" });
        await db.SaveChangesAsync(default);
        var directory = services.GetRequiredService<ICustomerDirectory>();
        var pointValue = services.GetRequiredService<IOptions<CustomerOptions>>().Value.RupeesPerPoint;
        var cap = pointValue * 25m;
        var redemption = await directory.RedeemForInvoiceAsync(DemoIds.CustomerKavitha, cap * 100, 20, cap, "NID-CAP");
        Assert.Equal(cap, redemption.DiscountRupees);
        var debit = Assert.Single(db.Loyalty.Where(x => x.Source == "redeem:NID-CAP"));
        Assert.Equal(DemoIds.CustomerKavitha, debit.CustomerId);
        Assert.Equal(-25, debit.Points);
        var disabled = await directory.RedeemForInvoiceAsync(DemoIds.CustomerKavitha, cap * 100, 0, cap, "NID-DISABLED");
        Assert.Equal(0m, disabled.DiscountRupees);
        Assert.DoesNotContain(db.Loyalty, x => x.Source == "redeem:NID-DISABLED");
    }
}
