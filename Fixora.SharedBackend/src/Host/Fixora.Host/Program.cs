using System.Text.Json.Serialization;
using Fixora.Customer.Api.Controllers;
using Fixora.Customer.Infrastructure;
using Fixora.Customer.Infrastructure.Persistence;
using Fixora.Manager.Api.Controllers;
using Fixora.Manager.Application.Advisor;
using Fixora.Manager.Application.Common;
using Fixora.Manager.Application.Jobs;
using Fixora.Manager.Infrastructure;
using Fixora.Manager.Infrastructure.Persistence;
using Fixora.Mechanic.Api.Controllers;
using Fixora.Mechanic.Infrastructure;
using Fixora.Mechanic.Infrastructure.Persistence;
using Fixora.Shared.Contracts;
using Fixora.Shared.Infrastructure;
using Fixora.Shared.Infrastructure.Api;
using Fixora.Shared.Infrastructure.Persistence;
using Fixora.Shared.Infrastructure.Realtime;
using Fixora.Shared.Infrastructure.Web;
using Fixora.SharedKernel;
using Fixora.Host;
using Serilog;

// ─────────────────────────────────────────────────────────────────────────────
//  FIXORA — ONE backend for the customer app, Fixora Rev (mechanic) and the
//  manager web. Three team-owned API surfaces + one SignalR hub + one SQL Server.
//     /api/v1/customer/*   Fixora.Customer.Api
//     /api/v1/mechanic/*   Fixora.Mechanic.Api
//     /api/v1/manager/*    Fixora.Manager.Api
//     /api/v1/notifications, /api/v1/auth/refresh, /api/v1/media  (shared)
//     /hubs/fixora         realtime (notifications + approval/job/queue/SOS events)
// ─────────────────────────────────────────────────────────────────────────────

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
// Secrets (Gemini key …) live in appsettings.Local.json: loaded last, git-ignored, never committed.
config.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true);

builder.Host.UseSerilog((ctx, lc) => lc
    .ReadFrom.Configuration(ctx.Configuration)
    .Enrich.FromLogContext()
    .WriteTo.Console(outputTemplate: "[{Timestamp:HH:mm:ss} {Level:u3}] {CorrelationId} {Message:lj}{NewLine}{Exception}"));

builder.Services.AddFixoraShared(config);
builder.Services.AddCustomerModule(config);
builder.Services.AddMechanicModule(config);
builder.Services.AddManagerModule(config);

builder.Services.AddControllers()
    .AddApplicationPart(typeof(CustomerControllerBase).Assembly)
    .AddApplicationPart(typeof(MechanicControllerBase).Assembly)
    .AddApplicationPart(typeof(StaffControllerBase).Assembly)
    .AddApplicationPart(typeof(NotificationsController).Assembly)
    .AddJsonOptions(o =>
    {
        o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        o.JsonSerializerOptions.Converters.Add(new UtcDateTimeJsonConverter());   // times always leave as UTC ("Z")
    });

builder.Services.AddOpenApi();
builder.Services.AddHealthChecks();

var origins = config.GetSection("Cors:Origins").Get<string[]>() ?? Array.Empty<string>();
builder.Services.AddCors(o => o.AddPolicy("apps", p =>
{
    if (origins.Length == 0) p.SetIsOriginAllowed(_ => true); // development: any origin (Flutter web, Angular dev server)
    else p.WithOrigins(origins);
    p.AllowAnyHeader().AllowAnyMethod().AllowCredentials().WithExposedHeaders(CorrelationIdMiddleware.Header);
}));

var app = builder.Build();

app.UseMiddleware<CorrelationIdMiddleware>();
// Audit F11: request log wraps the error handler, so it records the FINAL status (404, not 500).
app.UseSerilogRequestLogging();
app.UseMiddleware<ErrorHandlingMiddleware>();
// Local dev: when the browser/app drops a request (refresh, page change, logout), let the
// DB query finish instead of cancelling it. Otherwise Visual Studio pauses on
// "TaskCanceledException: A task was canceled" every time. SignalR (/hubs) keeps its own token.
if (app.Environment.IsDevelopment() || System.Diagnostics.Debugger.IsAttached)
{
    app.Use((ctx, next) =>
    {
        if (!ctx.Request.Path.StartsWithSegments("/hubs"))
            ctx.RequestAborted = CancellationToken.None;
        return next(ctx);
    });
}
app.UseCors("apps");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<FixoraHub>("/hubs/fixora");
app.MapOpenApi();
app.MapFixoraSwagger();   // Swagger UI → http://localhost:5080/swagger
app.MapHealthChecks("/health");
app.MapGet("/", () => Results.Ok(new
{
    name = "Fixora API",
    version = "1.0.0",
    surfaces = new[] { "/api/v1/customer", "/api/v1/mechanic", "/api/v1/manager" },
    realtime = "/hubs/fixora",
    openApi = "/openapi/v1.json",
    swagger = "/swagger",
}));

await InitialiseDatabaseAsync(app);
app.Run();

static async Task InitialiseDatabaseAsync(WebApplication app)
{
    await using var scope = app.Services.CreateAsyncScope();
    var sp = scope.ServiceProvider;
    var cfg = sp.GetRequiredService<IConfiguration>();
    var logger = sp.GetRequiredService<ILoggerFactory>().CreateLogger("Database");

    // One SQL Server, one schema per owner. Each context applies its own EF Core migrations
    // (SQL Server) or just creates its tables (in-memory demo / tests).
    await sp.GetRequiredService<SharedDbContext>().MigrateOrCreateAsync();
    await sp.GetRequiredService<CustomerDbContext>().MigrateOrCreateAsync();
    await sp.GetRequiredService<MechanicDbContext>().MigrateOrCreateAsync();
    await sp.GetRequiredService<ManagerDbContext>().MigrateOrCreateAsync();
    await sp.GetRequiredService<ControlDbContext>().MigrateOrCreateAsync();   // Manager / Auto mode

    if (cfg.GetValue("Database:Seed", true))
    {
        var passwords = sp.GetRequiredService<IPasswordService>();
        var clock = sp.GetRequiredService<IClock>();
        await CustomerSeeder.SeedAsync(sp.GetRequiredService<CustomerDbContext>(), passwords, clock);
        await MechanicSeeder.SeedAsync(sp.GetRequiredService<MechanicDbContext>(), passwords);
        await ManagerSeeder.SeedAsync(sp.GetRequiredService<ManagerDbContext>(), passwords, clock);
        await sp.GetRequiredService<QueueService>().RecalculateAsync();
        // First run: compute this week's Smart Advisor briefing so the dashboard opens with the planted insights.
        var advisor = sp.GetRequiredService<AdvisorService>();
        if ((await advisor.GetBriefingAsync()).Insights.Count == 0) await advisor.RunWeeklyAsync();
        logger.LogInformation("Demo garage seeded (see DemoIds for logins)");
    }
}

public partial class Program { }
