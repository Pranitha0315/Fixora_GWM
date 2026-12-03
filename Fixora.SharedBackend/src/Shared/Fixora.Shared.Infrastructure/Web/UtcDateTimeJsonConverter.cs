using System.Text.Json;
using System.Text.Json.Serialization;

namespace Fixora.Shared.Infrastructure.Web;

/// <summary>
/// Every time the API sends is UTC. SQL Server hands DateTime values back without a
/// kind, so without this they went out as "2026-12-01T08:19:16" (no "Z") and browsers
/// and phones read them as local time: 8:19 AM instead of 1:49 PM in Sri Lanka.
/// Writing always adds the "Z"; reading is left exactly as before.
/// </summary>
public sealed class UtcDateTimeJsonConverter : JsonConverter<DateTime>
{
    public override DateTime Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        => reader.GetDateTime();

    public override void Write(Utf8JsonWriter writer, DateTime value, JsonSerializerOptions options)
        => writer.WriteStringValue(value.Kind switch
        {
            DateTimeKind.Utc => value,
            DateTimeKind.Local => value.ToUniversalTime(),
            _ => DateTime.SpecifyKind(value, DateTimeKind.Utc),
        });
}
