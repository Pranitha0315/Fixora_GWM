using Fixora.Manager.Application.Common;
using Fixora.Shared.Infrastructure.Ai;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Fixora.Manager.Infrastructure.Ai;

/// <summary>Smart Advisor chat with Google Gemini (free AI Studio key). Grounded: answers only from the JSON facts.</summary>
public sealed class GeminiAdvisorAi(HttpClient http, IConfiguration config, ILogger<GeminiAdvisorAi> logger) : IAdvisorAi
{
    internal const string Prompt = """
        You are the Smart Advisor inside a car-garage management system in Sri Lanka, talking to the garage manager.
        Answer the manager's question using ONLY the JSON facts provided. Never invent a number, name, part or price
        that is not in the facts; if the facts do not cover the question, say so in one sentence and suggest what they can ask.
        The facts hold: "metrics" (last 7 days vs 4-week average, idle slots, comebacks, stock risk, unpaid invoices, no-shows),
        "insights" (this week's advisor findings) and "live" (garage local time now, today's bookings with time, customer,
        vehicle, service, status, mechanic and bay; booking counts for the next 7 days; requests waiting for confirmation;
        open job cards; mechanics with on-duty status and today's load; the service price list; and "askedAbout": the visit
        history of any vehicle or customer named in the question). "today" means live.today in the garage's time zone.
        Money is in Sri Lankan rupees (write "Rs 12,500"). Reply in the language of the question: English, Tamil (Tamil script)
        or Tanglish. Keep it under 120 words; a short list is fine for bookings or jobs. End with one concrete action when it makes sense.
        """;

    public async Task<string?> AnswerAsync(string question, string factsJson, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(question)) return null;
        var answer = await Gemini.GenerateAsync(http, config, logger, Prompt,
            $"Facts (JSON):\n{factsJson}\n\nManager's question: {question}", ct: ct);
        return string.IsNullOrWhiteSpace(answer) ? null : answer;
    }
}
