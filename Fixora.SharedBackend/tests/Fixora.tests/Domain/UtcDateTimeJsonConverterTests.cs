using System.Text.Json;
using Fixora.Shared.Infrastructure.Web;

namespace Fixora.Tests.Domain;

/// <summary>Times leave the API as UTC with "Z", so the web and the apps show Sri Lanka time correctly.</summary>
public sealed class UtcDateTimeJsonConverterTests
{
    private static readonly JsonSerializerOptions Options = new() { Converters = { new UtcDateTimeJsonConverter() } };

    [Fact]
    public void A_time_read_back_from_sql_server_goes_out_as_utc()
    {
        var fromDb = new DateTime(2026, 12, 1, 8, 19, 16, DateTimeKind.Unspecified);
        Assert.Equal("\"2026-12-01T08:19:16Z\"", JsonSerializer.Serialize(fromDb, Options));
    }

    [Fact]
    public void Utc_and_nullable_times_keep_the_same_instant()
    {
        var utc = new DateTime(2026, 12, 1, 8, 19, 16, DateTimeKind.Utc);
        Assert.Equal("\"2026-12-01T08:19:16Z\"", JsonSerializer.Serialize(utc, Options));
        Assert.Equal("{\"At\":\"2026-12-01T08:19:16Z\",\"None\":null}",
            JsonSerializer.Serialize(new { At = (DateTime?)utc, None = (DateTime?)null }, Options));
    }

    [Fact]
    public void Reading_is_unchanged()
    {
        var read = JsonSerializer.Deserialize<DateTime>("\"2026-12-02T10:00:00\"", Options);
        Assert.Equal(DateTimeKind.Unspecified, read.Kind);
        Assert.Equal(10, read.Hour);
    }
}
