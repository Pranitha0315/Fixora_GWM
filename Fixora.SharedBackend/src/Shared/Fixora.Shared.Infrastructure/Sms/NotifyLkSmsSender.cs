using System.Text.Json;
using Fixora.Shared.Contracts;
using Fixora.SharedKernel;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Fixora.Shared.Infrastructure.Sms;

/// <summary>
/// Notify.lk SMS gateway (Sri Lanka). Free trial uses SenderId "NotifyDEMO".
/// Put UserId + ApiKey only in git-ignored appsettings.Local.json.
/// </summary>
public sealed class NotifyLkSmsSender(HttpClient http, IOptions<SmsOptions> options, ILogger<NotifyLkSmsSender> logger) : ISmsSender
{
    private const string DefaultEndpoint = "https://app.notify.lk/api/v1/send";

    private SmsOptions O => options.Value;

    public bool Delivers =>
        !string.IsNullOrWhiteSpace(O.ApiKey) && !string.IsNullOrWhiteSpace(O.UserId);

    public string MechanicAppUrl => (O.MechanicAppUrl ?? "").Trim().TrimEnd('/');

    public async Task SendAsync(string phone, string text, CancellationToken ct = default)
    {
        var to = TextLkSmsSender.ToInternational(phone)
            ?? throw new ValidationException("Enter a Sri Lankan mobile number like 0771234567.");

        if (!Delivers)
        {
            logger.LogInformation("SMS (not sent: Notify.lk UserId/ApiKey empty) to {Phone}: {Text}", to, text);
            return;
        }

        var endpoint = string.IsNullOrWhiteSpace(O.Endpoint) ? DefaultEndpoint : O.Endpoint.Trim();
        var senderId = string.IsNullOrWhiteSpace(O.SenderId) ? "NotifyDEMO" : O.SenderId.Trim();

        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint)
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["user_id"] = O.UserId.Trim(),
                ["api_key"] = O.ApiKey.Trim(),
                ["sender_id"] = senderId,
                ["to"] = to,
                ["message"] = text,
            }),
        };
        request.Headers.Accept.ParseAdd("application/json");

        string body;
        try
        {
            using var response = await http.SendAsync(request, ct);
            body = await response.Content.ReadAsStringAsync(ct);
            if (response.IsSuccessStatusCode && IsSuccess(body))
            {
                logger.LogInformation("Notify.lk SMS sent to {Phone}", to);
                return;
            }
            logger.LogWarning("Notify.lk SMS to {Phone} refused ({Status}): {Body}", to, (int)response.StatusCode, body);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            logger.LogWarning(ex, "Notify.lk SMS to {Phone} could not reach the gateway", to);
            throw new AppException(503, "sms_failed", "The SMS service could not be reached. Try again shortly.");
        }

        throw new AppException(503, "sms_failed", "The SMS service refused the message: " + ErrorText(body));
    }

    private static bool IsSuccess(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            return doc.RootElement.TryGetProperty("status", out var s) &&
                   string.Equals(s.GetString(), "success", StringComparison.OrdinalIgnoreCase);
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static string ErrorText(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.TryGetProperty("data", out var data))
            {
                if (data.ValueKind == JsonValueKind.String && data.GetString() is { Length: > 0 } s)
                    return Truncate(s);
                if (data.ValueKind == JsonValueKind.Object && data.TryGetProperty("message", out var m) &&
                    m.GetString() is { Length: > 0 } msg)
                    return Truncate(msg);
            }
            if (doc.RootElement.TryGetProperty("message", out var top) && top.GetString() is { Length: > 0 } t)
                return Truncate(t);
        }
        catch (JsonException)
        {
        }
        return "unknown error";
    }

    private static string Truncate(string text) => text.Length > 160 ? text[..160] : text;
}
