using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Fixora.SharedKernel;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Fixora.Customer.Application.DriveSense;
using Fixora.Customer.Application.Vehicles;
using Fixora.Manager.Contracts;
using Fixora.Shared.Contracts;
using Fixora.Shared.Infrastructure.Seeding;

namespace Fixora.Tests.Integration;

/// <summary>
/// Serializes this suite: FixoraFactory configures InMemory via process-wide env vars,
/// so parallel hosts can collide on Database__InMemoryName during seed.
/// </summary>
[CollectionDefinition("drivesense-suggestion-http", DisableParallelization = true)]
public sealed class DriveSenseSuggestionHttpCollection;

/// <summary>
/// FX13-D09-NID-2 Slice 1 (tests-only): characterize maintenance suggestion list/dismiss
/// and one-tap book → DriveSense booking attribution. Does not edit THA weekly workers,
/// suggestion engine production, or Shared_Backend-divergent files.
/// </summary>
[Collection("drivesense-suggestion-http")]
public sealed class DriveSenseSuggestionHttpTests
{
    private const string SuggestionsUrl = "/api/v1/customer/suggestions";

    private static FixoraFactory NewFactory() => new();

    private sealed class ReplayClock : IClock
    {
        public DateTime UtcNow { get; set; } = DateTime.UtcNow;
    }

    private static async Task<HttpClient> LoginAsync(HttpClient client, string email)
    {
        using var response = await client.PostAsJsonAsync("/api/v1/customer/auth/login",
            new { email, password = "Fixora@123" });
        response.EnsureSuccessStatusCode();
        var tokens = (await response.Content.ReadFromJsonAsync<AuthTokens>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.AccessToken);
        return client;
    }

    private static async Task<HttpClient> ArunAsync(FixoraFactory factory)
        => await factory.LoginAsync(
            "/api/v1/customer/auth/login",
            new { email = "arun@fixora.lk", password = "Fixora@123" });

    private static async Task<SuggestionDto> KavithaOpenSuspensionAsync(HttpClient kavitha)
    {
        var list = await kavitha.GetFromJsonAsync<List<SuggestionDto>>(SuggestionsUrl);
        Assert.NotNull(list);
        var open = list!.SingleOrDefault(s =>
            s.Status == "Open"
            && s.VehicleId == DemoIds.VehicleWagonR
            && s.Component == "Suspension");
        Assert.NotNull(open);
        return open!;
    }

    private static async Task<DateTime> FirstFreeSlotAsync(HttpClient client, Guid serviceId, int minFreeBays = 1, DateOnly? today = null)
    {
        var localToday = today ?? DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330));
        for (var offset = 2; offset <= 21; offset++)
        {
            var day = localToday.AddDays(offset);
            if (day.DayOfWeek == DayOfWeek.Sunday)
            {
                continue;
            }

            var slots = await client.GetFromJsonAsync<List<SlotDto>>(
                $"/api/v1/customer/appointments/slots?date={day:yyyy-MM-dd}&serviceId={serviceId}");
            var slot = slots?.FirstOrDefault(s => s.FreeBays >= minFreeBays);
            if (slot is not null)
            {
                return slot.Start;
            }
        }

        throw new InvalidOperationException("No free demo slot found for suggestion booking HTTP tests.");
    }

    [Theory]
    [InlineData(-1, -7)] // Sunday 23:59 UTC, with the trip in the ending week.
    [InlineData(20, 0)] // Monday 00:20 UTC, with the trip exactly at the new week's start.
    public async Task Replay_requires_consent_and_generates_a_notified_bookable_suggestion(
        int minutesFromMonday, int expectedWeekOffsetDays)
    {
        var monday = new DateTime(2026, 12, 7, 0, 0, 0, DateTimeKind.Utc);
        var replayAt = monday.AddMinutes(minutesFromMonday);
        var expectedWeek = DateOnly.FromDateTime(monday.AddDays(expectedWeekOffsetDays));
        var clock = new ReplayClock();
        await using var factory = NewFactory();
        await using var host = factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IClock>();
            services.AddSingleton<IClock>(clock);
        }));
        using var owner = await LoginAsync(host.CreateClient(), "kavitha@fixora.lk");
        using var other = await LoginAsync(host.CreateClient(), "arun@fixora.lk");
        // JWT validity uses wall time. Freeze application time only after both logins.
        clock.UtcNow = replayAt;
        var registration = $"NP REPLAY-{Guid.NewGuid().ToString("N")[..6]}";
        var created = (await owner.PostAsJsonAsync("/api/v1/customer/vehicles",
            new VehicleUpsert(registration, "Toyota", "Vitz", 2018, "Car", 45000, "Silver", "Petrol")))
            .EnsureSuccessStatusCode();
        var vehicle = (await created.Content.ReadFromJsonAsync<VehicleDto>())!;
        var vehiclePath = $"/api/v1/customer/drivesense/vehicles/{vehicle.Id}";
        var consentPath = $"/api/v1/customer/vehicles/{vehicle.Id}/drivesense";

        Assert.Equal(HttpStatusCode.Forbidden, (await owner.PostAsync($"{vehiclePath}/simulate", null)).StatusCode);
        (await owner.PutAsJsonAsync(consentPath, new DriveSenseConsent(true))).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"{vehiclePath}/simulate", null)).StatusCode);
        Assert.Empty((await owner.GetFromJsonAsync<List<TripDto>>($"{vehiclePath}/trips"))!);

        var response = (await owner.PostAsync($"{vehiclePath}/simulate", null)).EnsureSuccessStatusCode();
        var replay = (await response.Content.ReadFromJsonAsync<ReplayResult>())!;
        Assert.Equal(100, replay.ScoreBefore);
        Assert.Equal(72, replay.ScoreAfter);
        Assert.Equal(8, replay.Trip.DistanceKm);
        Assert.Equal(14, replay.Trip.PotholeCount);
        Assert.Equal(3, replay.Trip.HarshBrakes);
        Assert.True(replay.Trip.Counted);
        var trip = Assert.Single((await owner.GetFromJsonAsync<List<TripDto>>($"{vehiclePath}/trips"))!);
        Assert.Equal(replay.Trip, trip);
        Assert.Equal(replayAt.AddMinutes(-20), trip.StartedAt);

        var summary = (await owner.GetFromJsonAsync<DriveSenseSummaryDto>(vehiclePath))!;
        var week = Assert.Single(summary.History);
        Assert.Equal(expectedWeek, week.WeekStart);
        Assert.Equal(trip.DistanceKm, week.DistanceKm);
        Assert.Equal(trip.PotholeCount, week.PotholeHits);
        Assert.Equal(replay.ScoreAfter, week.DriveScore);
        Assert.Equal(week.DriveScore, summary.CurrentScore);
        var suggestion = Assert.Single(replay.NewSuggestions, s => s.Component == "Brake pads");
        Assert.Contains(summary.OpenSuggestions, s => s.Id == suggestion.Id);
        var notes = (await owner.GetFromJsonAsync<List<NotificationDto>>("/api/v1/notifications"))!;
        Assert.Single(notes, n => n.Type == NotificationTypes.MaintenanceSuggested && n.EntityId == suggestion.Id);
        var otherNotes = (await other.GetFromJsonAsync<List<NotificationDto>>("/api/v1/notifications"))!;
        Assert.DoesNotContain(otherNotes, n => n.EntityId == suggestion.Id);

        var repeatResponse = (await owner.PostAsync($"{vehiclePath}/simulate", null)).EnsureSuccessStatusCode();
        var repeat = (await repeatResponse.Content.ReadFromJsonAsync<ReplayResult>())!;
        Assert.NotEqual(replay.Trip.Id, repeat.Trip.Id);
        Assert.Empty(repeat.NewSuggestions);
        var open = (await owner.GetFromJsonAsync<List<SuggestionDto>>(SuggestionsUrl))!;
        Assert.Equal(suggestion.Id, Assert.Single(open, s => s.VehicleId == vehicle.Id
            && s.Component == "Brake pads" && s.Status == "Open").Id);
        var afterRepeat = (await owner.GetFromJsonAsync<List<NotificationDto>>("/api/v1/notifications"))!;
        Assert.Single(afterRepeat, n => n.Type == NotificationTypes.MaintenanceSuggested && n.EntityId == suggestion.Id);

        var slot = await FirstFreeSlotAsync(owner, suggestion.SuggestedServiceId,
            today: DateOnly.FromDateTime(clock.UtcNow.AddMinutes(330)));
        using var book = new HttpRequestMessage(HttpMethod.Post, $"{SuggestionsUrl}/{suggestion.Id}/book")
        {
            Content = JsonContent.Create(new BookSuggestionRequest(slot)),
        };
        book.Headers.Add("Idempotency-Key", $"replay-book-{Guid.NewGuid():N}");
        var booking = (await (await owner.SendAsync(book)).EnsureSuccessStatusCode()
            .Content.ReadFromJsonAsync<BookingDto>())!;
        Assert.Equal(vehicle.Id, booking.VehicleId);
        Assert.Equal(suggestion.SuggestedServiceId, booking.ServiceId);
        Assert.Equal("DriveSense", booking.Source);
        var suggestions = (await owner.GetFromJsonAsync<List<SuggestionDto>>(SuggestionsUrl))!;
        Assert.Equal("Booked", Assert.Single(suggestions, s => s.Id == suggestion.Id).Status);
    }

    [Fact]
    public async Task Kavitha_lists_seeded_open_suspension_suggestion()
    {
        await using var factory = NewFactory();
        var kavitha = await factory.Customer();

        var response = await kavitha.GetAsync(SuggestionsUrl);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var list = (await response.Content.ReadFromJsonAsync<List<SuggestionDto>>())!;
        var open = list.Single(s => s.Status == "Open" && s.Component == "Suspension");
        Assert.Equal(DemoIds.VehicleWagonR, open.VehicleId);
        Assert.Equal(DemoIds.ServiceSuspension, open.SuggestedServiceId);
        Assert.Contains("rough roads", open.Reason, StringComparison.OrdinalIgnoreCase);
        Assert.True(open.WearFactor >= 1.0);
    }

    [Fact]
    public async Task Book_open_suggestion_attributes_booking_as_DriveSense_and_closes_suggestion()
    {
        await using var factory = NewFactory();
        var kavitha = await factory.Customer();
        var suggestion = await KavithaOpenSuspensionAsync(kavitha);
        var slot = await FirstFreeSlotAsync(kavitha, DemoIds.ServiceSuspension);
        var key = $"d09-nid-2-book-{Guid.NewGuid():N}";

        var request = new HttpRequestMessage(HttpMethod.Post, $"{SuggestionsUrl}/{suggestion.Id}/book")
        {
            Content = JsonContent.Create(new BookSuggestionRequest(slot))
        };
        request.Headers.TryAddWithoutValidation("Idempotency-Key", key);

        var response = await kavitha.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var booking = (await response.Content.ReadFromJsonAsync<BookingDto>())!;
        Assert.Equal("DriveSense", booking.Source);
        Assert.Equal(DemoIds.VehicleWagonR, booking.VehicleId);
        Assert.Equal(DemoIds.ServiceSuspension, booking.ServiceId);
        Assert.Equal(slot, booking.SlotStart);
        Assert.Contains("DriveSense:", booking.Notes ?? "", StringComparison.Ordinal);

        var after = (await kavitha.GetFromJsonAsync<List<SuggestionDto>>(SuggestionsUrl))!;
        var closed = after.Single(s => s.Id == suggestion.Id);
        Assert.Equal("Booked", closed.Status);
    }

    [Fact]
    public async Task Rebook_closed_suggestion_returns_suggestion_closed()
    {
        await using var factory = NewFactory();
        var kavitha = await factory.Customer();
        var suggestion = await KavithaOpenSuspensionAsync(kavitha);
        var slot = await FirstFreeSlotAsync(kavitha, DemoIds.ServiceSuspension);

        var first = new HttpRequestMessage(HttpMethod.Post, $"{SuggestionsUrl}/{suggestion.Id}/book")
        {
            Content = JsonContent.Create(new BookSuggestionRequest(slot))
        };
        first.Headers.TryAddWithoutValidation("Idempotency-Key", $"d09-book-1-{Guid.NewGuid():N}");
        (await kavitha.SendAsync(first)).EnsureSuccessStatusCode();

        var second = new HttpRequestMessage(HttpMethod.Post, $"{SuggestionsUrl}/{suggestion.Id}/book")
        {
            Content = JsonContent.Create(new BookSuggestionRequest(slot))
        };
        second.Headers.TryAddWithoutValidation("Idempotency-Key", $"d09-book-2-{Guid.NewGuid():N}");
        var response = await kavitha.SendAsync(second);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var error = (await response.Content.ReadFromJsonAsync<ApiErrorResponse>())!;
        Assert.Equal("suggestion_closed", error.Code);
    }

    [Fact]
    public async Task Dismiss_open_suggestion_marks_dismissed_and_blocks_book()
    {
        await using var factory = NewFactory();
        var kavitha = await factory.Customer();
        var suggestion = await KavithaOpenSuspensionAsync(kavitha);

        var dismiss = await kavitha.PostAsync($"{SuggestionsUrl}/{suggestion.Id}/dismiss", null);
        Assert.Equal(HttpStatusCode.OK, dismiss.StatusCode);
        var dismissed = (await dismiss.Content.ReadFromJsonAsync<SuggestionDto>())!;
        Assert.Equal("Dismissed", dismissed.Status);

        var slot = await FirstFreeSlotAsync(kavitha, DemoIds.ServiceSuspension);
        var book = new HttpRequestMessage(HttpMethod.Post, $"{SuggestionsUrl}/{suggestion.Id}/book")
        {
            Content = JsonContent.Create(new BookSuggestionRequest(slot))
        };
        book.Headers.TryAddWithoutValidation("Idempotency-Key", $"d09-dismiss-book-{Guid.NewGuid():N}");
        var response = await kavitha.SendAsync(book);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var error = (await response.Content.ReadFromJsonAsync<ApiErrorResponse>())!;
        Assert.Equal("suggestion_closed", error.Code);
    }

    [Fact]
    public async Task Anonymous_list_returns_unauthorized()
    {
        await using var factory = NewFactory();
        var client = factory.CreateClient();

        var response = await client.GetAsync(SuggestionsUrl);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Other_customer_cannot_book_foreign_suggestion()
    {
        await using var factory = NewFactory();
        var kavitha = await factory.Customer();
        var arun = await ArunAsync(factory);
        var suggestion = await KavithaOpenSuspensionAsync(kavitha);
        var slot = await FirstFreeSlotAsync(arun, DemoIds.ServiceSuspension);

        var request = new HttpRequestMessage(HttpMethod.Post, $"{SuggestionsUrl}/{suggestion.Id}/book")
        {
            Content = JsonContent.Create(new BookSuggestionRequest(slot))
        };
        request.Headers.TryAddWithoutValidation("Idempotency-Key", $"d09-foreign-{Guid.NewGuid():N}");

        var response = await arun.SendAsync(request);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var error = (await response.Content.ReadFromJsonAsync<ApiErrorResponse>())!;
        Assert.Equal("not_found", error.Code);
    }
}
