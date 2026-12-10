using System.Net.Http.Json;
using System.Text.Json;
using Fixora.Shared.Contracts;
using Fixora.SharedKernel;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Fixora.Shared.Infrastructure.Sms;

/// <summary>
/// "Sms" settings for the Text.lk gateway (Sri Lanka). ApiKey is a secret: put it only in the
/// git-ignored appsettings.Local.json. A free Text.lk test account comes with credits and the
/// demo sender ID "TextLKDemo".
/// </summary>
public sealed class SmsOptions
{
    /// <summary>"NotifyLk" (customer OTP + mechanic invites) or "TextLk".</summary>
    public string Provider { get; set; } = "NotifyLk";

    /// <summary>Notify.lk user_id from the settings page. Empty for Text.lk.</summary>
    public string UserId { get; set; } = "";

    public string ApiKey { get; set; } = "";
    public string SenderId { get; set; } = "NotifyDEMO";
    public string Endpoint { get; set; } = "";

    /// <summary>Public URL of the mechanic app (e.g. https://fixora-mechanic.vercel.app). Empty: the SMS carries only the code.</summary>
    public string MechanicAppUrl { get; set; } = "";
}

/// <summary>Sends SMS through Text.lk's JSON API (Bearer API key). Without a key it only logs the message.</summary>
public sealed class TextLkSmsSender(HttpClient http, IOptions<SmsOptions> options, ILogger<TextLkSmsSender> logger) : ISmsSender
{
    private SmsOptions O => options.Value;

    public bool Delivers => !string.IsNullOrWhiteSpace(O.ApiKey);

    public string MechanicAppUrl => (O.MechanicAppUrl ?? "").Trim().TrimEnd('/');

    public async Task SendAsync(string phone, string text, CancellationToken ct = default)
    {
        var to = ToInternational(phone)
            ?? throw new ValidationException("Enter a Sri Lankan mobile number like 0771234567.");
        if (!Delivers)
        {
            logger.LogInformation("SMS (not sent: Sms:ApiKey is empty) to {Phone}: {Text}", to, text);
            return;
        }

        var endpoint = string.IsNullOrWhiteSpace(O.Endpoint) ? "https://app.text.lk/api/v3/sms/send" : O.Endpoint.Trim();
        var senderId = string.IsNullOrWhiteSpace(O.SenderId) ? "TextLKDemo" : O.SenderId.Trim();
        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint)
        {
            Content = JsonContent.Create(new { recipient = to, sender_id = senderId, type = "plain", message = text }),
        };
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", O.ApiKey.Trim());
        request.Headers.Accept.ParseAdd("application/json");

        string body;
        try
        {
            using var response = await http.SendAsync(request, ct);
            body = await response.Content.ReadAsStringAsync(ct);
            if (response.IsSuccessStatusCode && IsSuccess(body))
            {
                logger.LogInformation("SMS sent to {Phone}", to);
                return;
            }
            logger.LogWarning("SMS to {Phone} refused ({Status}): {Body}", to, (int)response.StatusCode, body);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            logger.LogWarning(ex, "SMS to {Phone} could not reach the gateway", to);
            throw new AppException(503, "sms_failed", "The SMS service could not be reached. Try again or share the code yourself.");
        }
        throw new AppException(503, "sms_failed", "The SMS service refused the message: " + ErrorText(body));
    }

    /// <summary>0771234567 / +94 77 123 4567 / 94771234567 → 94771234567; null when it is not a Sri Lankan mobile number.</summary>
    public static string? ToInternational(string? phone)
    {
        var d = new string((phone ?? "").Where(char.IsAsciiDigit).ToArray());
        if (d.Length == 10 && d.StartsWith('0')) d = "94" + d[1..];
        else if (d.Length == 9 && d.StartsWith('7')) d = "94" + d;
        return d.Length == 11 && d.StartsWith("947") ? d : null;
    }

    private static bool IsSuccess(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            return doc.RootElement.TryGetProperty("status", out var s) && s.GetString() == "success";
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
            if (doc.RootElement.TryGetProperty("message", out var m) && m.GetString() is { Length: > 0 } text)
                return text.Length > 160 ? text[..160] : text;
        }
        catch (JsonException)
        {
        }
        return "unknown error";
    }
}
