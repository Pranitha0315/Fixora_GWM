using System.Net;
using System.Net.Mail;
using Fixora.Shared.Contracts;
using Fixora.SharedKernel;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Fixora.Shared.Infrastructure.Email;

/// <summary>
/// "Email" settings. Username and AppPassword are secrets: put them only in the git-ignored
/// appsettings.Local.json. Gmail: turn on 2-Step Verification, then create an App Password.
/// </summary>
public sealed class EmailOptions
{
    public string SmtpHost { get; set; } = "smtp.gmail.com";
    public int SmtpPort { get; set; } = 587;
    /// <summary>The sending mailbox, e.g. fixora.noreply@gmail.com.</summary>
    public string Username { get; set; } = "";
    /// <summary>Gmail App Password (16 letters; spaces are ignored). Never the normal Gmail password.</summary>
    public string AppPassword { get; set; } = "";
    /// <summary>Shown as the sender; empty = Username.</summary>
    public string FromAddress { get; set; } = "";
    public string FromName { get; set; } = "FIXORA";
    /// <summary>
    /// Development / viva demo only: the staff "Forgot password" page also shows the code on screen
    /// (the email is still sent when a mail server is set up). Off in appsettings.json.
    /// </summary>
    public bool DevShowCode { get; set; }
}

/// <summary>Sends plain-text email over SMTP (STARTTLS) with the .NET mail client; no extra package.</summary>
public sealed class SmtpMailer(IOptions<EmailOptions> options, ILogger<SmtpMailer> logger) : IMailer
{
    private EmailOptions O => options.Value;

    public bool Delivers => !string.IsNullOrWhiteSpace(O.Username) && !string.IsNullOrWhiteSpace(O.AppPassword);

    public bool ShowCodesForDemo => O.DevShowCode;

    public async Task SendAsync(string to, string subject, string textBody, CancellationToken ct = default)
    {
        var domain = to.Split('@').LastOrDefault();
        if (!Delivers)
        {
            // No mail server: nothing leaves the machine. The address is never logged in full (NFR-07).
            logger.LogInformation("Email not sent (no mail server set up): {Subject} to ***@{Domain}", subject, domain);
            return;
        }

        var o = O;
        using var message = new MailMessage
        {
            From = new MailAddress(string.IsNullOrWhiteSpace(o.FromAddress) ? o.Username : o.FromAddress, o.FromName),
            Subject = subject,
            Body = textBody,
            IsBodyHtml = false,
        };
        message.To.Add(to);

        using var smtp = new SmtpClient(o.SmtpHost, o.SmtpPort)
        {
            EnableSsl = true,
            UseDefaultCredentials = false,
            DeliveryMethod = SmtpDeliveryMethod.Network,
            Credentials = new NetworkCredential(o.Username, o.AppPassword.Replace(" ", "")),
            Timeout = 15000,
        };
        try
        {
            await smtp.SendMailAsync(message, ct);
            logger.LogInformation("Email sent: {Subject} to ***@{Domain}", subject, domain);
        }
        catch (Exception ex) when (ex is SmtpException or InvalidOperationException or FormatException)
        {
            logger.LogWarning(ex, "Email failed: {Subject} to ***@{Domain}", subject, domain);
            throw new AppException(503, "email_failed", "The email could not be sent right now. Try again in a minute.");
        }
    }
}
