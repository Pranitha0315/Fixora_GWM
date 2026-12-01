using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Fixora.Mechanic.Application.Common;
using Fixora.Mechanic.Infrastructure;
using Fixora.Mechanic.Infrastructure.Ai;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Fixora.Tests.Integration;

public sealed class GeminiFixProofProviderContractTests
{
    [Theory]
    [InlineData("ta", "Tamil (ta-IN)", "\u0bb5\u0ba3\u0b95\u0bcd\u0b95\u0bae\u0bcd")]
    [InlineData("en", "English (en-IN)", "Brake pads are worn.")]
    public async Task Configured_STT_adapter_sends_correct_audio_and_parses_transcript(
        string language, string hint, string expected)
    {
        var handler = new MockGemini("  " + expected + "  ");
        using var provider = BuildProvider(handler);
        using var scope = provider.CreateScope();
        var adapter = Assert.IsType<GeminiSpeechToText>(scope.ServiceProvider.GetRequiredService<ISpeechToText>());
        var audio = new byte[1024];
        "RIFF"u8.CopyTo(audio);
        using var input = new MemoryStream(audio);
        Assert.Equal(expected, await adapter.TranscribeAsync(input, "audio/ogg", language));
        var content = handler.Body.GetProperty("contents")[0].GetProperty("parts");
        Assert.Contains(hint, content[0].GetProperty("text").GetString());
        Assert.Equal("audio/wav", content[1].GetProperty("inlineData").GetProperty("mimeType").GetString());
        Assert.Equal(audio, content[1].GetProperty("inlineData").GetProperty("data").GetBytesFromBase64());
    }

    [Fact]
    public async Task Configured_drafter_maps_bilingual_JSON_and_current_JSON_mode_contract()
    {
        const string tamil = "\u0bb5\u0ba3\u0b95\u0bcd\u0b95\u0bae\u0bcd";
        var handler = new MockGemini(JsonSerializer.Serialize(new
        {
            findingEn = "Pads are worn.", findingTa = tamil,
            recommendationEn = "Replace the pads.", recommendationTa = tamil, severity = "Urgent"
        }));
        using var provider = BuildProvider(handler);
        using var scope = provider.CreateScope();
        var drafter = Assert.IsType<GeminiInspectionDrafter>(scope.ServiceProvider.GetRequiredService<IInspectionDrafter>());
        var result = await drafter.DraftAsync(new DraftInput("Pads", "Pads are worn.", "ta", "Attention"));
        Assert.Equal(new DraftOutput("Pads are worn.", tamil, "Replace the pads.", tamil, "Urgent", "ai"), result);
        var config = handler.Body.GetProperty("generationConfig");
        Assert.Equal("application/json", config.GetProperty("responseMimeType").GetString());
        // Characterization. Provider schema enforcement requires an owner decision.
        Assert.False(config.TryGetProperty("responseSchema", out _));
    }

    [Theory]
    [InlineData("{broken")]
    [InlineData("{\"findingTa\":\"missing findingEn\"}")]
    public async Task Malformed_or_incomplete_draft_preserves_the_local_fallback(string body)
    {
        var handler = new MockGemini(body);
        using var provider = BuildProvider(handler);
        using var scope = provider.CreateScope();
        var drafter = scope.ServiceProvider.GetRequiredService<IInspectionDrafter>();
        var input = new DraftInput("Pads", "Pads are worn.", "ta", "Attention");
        var result = await drafter.DraftAsync(input);
        Assert.Equal(await new TemplateInspectionDrafter().DraftAsync(input), result);
        Assert.Equal("template", result.Source);
    }

    private static ServiceProvider BuildProvider(MockGemini handler)
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:Provider"] = "InMemory", ["Stt:Provider"] = "Gemini", ["Ai:Provider"] = "Gemini",
            ["Ai:GeminiEndpoint"] = "https://gemini-test.invalid/models",
            ["Ai:GeminiModel"] = "mock-model", ["Ai:GeminiApiKey"] = "synthetic-test-marker",
        }).Build();
        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(config);
        services.AddMechanicModule(config);
        services.AddHttpClient(nameof(ISpeechToText)).ConfigurePrimaryHttpMessageHandler(() => handler);
        services.AddHttpClient(nameof(IInspectionDrafter)).ConfigurePrimaryHttpMessageHandler(() => handler);
        return services.BuildServiceProvider();
    }

    private sealed class MockGemini(string reply) : HttpMessageHandler
    {
        public JsonElement Body { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Assert.Equal(HttpMethod.Post, request.Method);
            Assert.Equal("https://gemini-test.invalid/models/mock-model:generateContent", request.RequestUri?.AbsoluteUri);
            Assert.True(request.Headers.Contains("x-goog-api-key"));
            using var parsed = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct));
            Body = parsed.RootElement.Clone();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new { candidates = new[] { new { content = new { parts = new[] { new { text = reply } } } } } }),
            };
        }
    }
}
