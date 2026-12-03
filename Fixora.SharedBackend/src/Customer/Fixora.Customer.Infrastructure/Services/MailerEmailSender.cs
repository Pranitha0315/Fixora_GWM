using Fixora.Customer.Application.Common;
using Fixora.Shared.Contracts;

namespace Fixora.Customer.Infrastructure.Services;

/// <summary>Customer OTP emails through the shared mailer (Gmail SMTP when set up).</summary>
public sealed class MailerEmailSender(IMailer mailer) : IEmailSender
{
    public bool Delivers => mailer.Delivers;

    public Task SendAsync(string to, string subject, string body, CancellationToken ct = default)
        => mailer.SendAsync(to, subject, body, ct);
}
