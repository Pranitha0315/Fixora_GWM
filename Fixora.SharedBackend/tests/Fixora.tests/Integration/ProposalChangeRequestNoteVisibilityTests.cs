using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Fixora.Manager.Application.Common;
using Fixora.Manager.Contracts;
using Fixora.Manager.Domain;
using Fixora.Shared.Contracts;
using Fixora.Shared.Infrastructure.Seeding;
using Fixora.SharedKernel;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Fixora.Tests.Integration;

/// <summary>
/// The manager note is internal. Customers do not receive it on the job card, on a proposal, on a change
/// request, or on pending approvals. Staff still see all three.
/// Uses the shared API host and removes the seeded rows afterwards.
/// </summary>
[Collection("api")]
public class ProposalChangeRequestNoteVisibilityTests(FixoraFactory factory)
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private const string JobSentinel = "JOB-NOTE-MASKED-SENTINEL-3a91";
    private const string ProposalSentinel = "PROPOSAL-NOTE-VISIBLE-SENTINEL-3a91";
    private const string ChangeSentinel = "CHANGE-NOTE-VISIBLE-SENTINEL-3a91";

    private async Task<HttpClient> ClientAsync(Guid userId, string role, string name)
    {
        using var scope = factory.Services.CreateScope();
        var tokens = await scope.ServiceProvider.GetRequiredService<ITokenService>().IssueAsync(userId, role, name);
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.AccessToken);
        return client;
    }

    private async Task SeedAsync()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IManagerDb>();
        var job = db.JobCards.Single(j => j.Id == DemoIds.JobKavithaToday);
        job.ManagerNote = JobSentinel;

        var proposal = new RepairProposal
        {
            JobCardId = job.Id,
            MechanicId = DemoIds.MechanicRavi,
            Status = ProposalStatus.AwaitingCustomer,
            MechanicNote = "vis-marker-3a91",
            ManagerNote = ProposalSentinel,
            SubmittedAt = DateTime.UtcNow,
            PublishedAt = DateTime.UtcNow,
        };
        proposal.Items.Add(new RepairItem
        {
            ProposalId = proposal.Id,
            JobCardId = job.Id,
            Title = "Pads",
            Kind = RepairItemKind.Part,
            Qty = 1,
            UnitPrice = 1000,
            Status = RepairItemStatus.AwaitingCustomer,
        });
        db.Proposals.Add(proposal);
        db.ChangeRequests.Add(new CustomerChangeRequest
        {
            JobCardId = job.Id,
            CustomerId = DemoIds.CustomerKavitha,
            Number = "CR-TEST-3A91",
            ChangesPipe = "Keep old parts",
            Details = "characterization",
            Status = ChangeRequestStatus.PendingManagerReview,
            ManagerNote = ChangeSentinel,
            CreatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync();
    }

    private async Task CleanupAsync()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IManagerDb>();
        var proposals = await db.Proposals.Include(p => p.Items).Where(p => p.ManagerNote == ProposalSentinel).ToListAsync();
        db.Proposals.RemoveRange(proposals);
        var changes = await db.ChangeRequests.Where(c => c.ManagerNote == ChangeSentinel).ToListAsync();
        db.ChangeRequests.RemoveRange(changes);
        var job = await db.JobCards.SingleAsync(j => j.Id == DemoIds.JobKavithaToday);
        if (job.ManagerNote == JobSentinel) job.ManagerNote = null;
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Customer_job_detail_hides_the_job_note_but_still_returns_proposal_and_change_request_notes()
    {
        await SeedAsync();
        try
        {
            var customer = await ClientAsync(DemoIds.CustomerKavitha, Roles.Customer, "Kavitha");
            var res = await customer.GetAsync($"/api/v1/customer/jobs/{DemoIds.JobKavithaToday}");
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            var body = await res.Content.ReadAsStringAsync();
            var detail = JsonSerializer.Deserialize<JobDetailDto>(body, Web)!;

            Assert.Null(detail.Job.ManagerNote);
            Assert.DoesNotContain(JobSentinel, body);
            var proposal = Assert.Single(detail.Proposals, p => p.MechanicNote == "vis-marker-3a91");
            var change = Assert.Single(detail.ChangeRequests, c => c.Number == "CR-TEST-3A91");
            Assert.Null(proposal.ManagerNote);
            Assert.Null(change.ManagerNote);
            Assert.DoesNotContain(ProposalSentinel, body);
            Assert.DoesNotContain(ChangeSentinel, body);
            Assert.Equal(DemoIds.JobKavithaToday, proposal.JobCardId);
            Assert.Equal(DemoIds.JobKavithaToday, change.JobCardId);
        }
        finally
        {
            await CleanupAsync();
        }
    }

    [Fact]
    public async Task Customer_pending_approvals_still_include_the_proposal_manager_note()
    {
        await SeedAsync();
        try
        {
            var customer = await ClientAsync(DemoIds.CustomerKavitha, Roles.Customer, "Kavitha");
            var res = await customer.GetAsync("/api/v1/customer/approvals/pending");
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            var body = await res.Content.ReadAsStringAsync();
            var pending = JsonSerializer.Deserialize<List<ProposalDto>>(body, Web)!;

            var proposal = Assert.Single(pending);
            Assert.Null(proposal.ManagerNote);
            Assert.DoesNotContain(ProposalSentinel, body);
            Assert.DoesNotContain(JobSentinel, body);
        }
        finally
        {
            await CleanupAsync();
        }
    }

    [Fact]
    public async Task Staff_job_detail_still_shows_all_three_notes()
    {
        await SeedAsync();
        try
        {
            var manager = await ClientAsync(DemoIds.Manager, Roles.Manager, "Manager");
            var res = await manager.GetAsync($"/api/v1/manager/jobs/{DemoIds.JobKavithaToday}");
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            var detail = (await res.Content.ReadFromJsonAsync<JobDetailDto>(Web))!;

            Assert.Equal(JobSentinel, detail.Job.ManagerNote);
            Assert.Contains(detail.Proposals, p => p.MechanicNote == "vis-marker-3a91" && p.ManagerNote == ProposalSentinel);
            Assert.Contains(detail.ChangeRequests, c => c.ManagerNote == ChangeSentinel);
        }
        finally
        {
            await CleanupAsync();
        }
    }

    [Fact]
    public async Task Customer_historical_manager_notes_are_hidden()
    {
        const string oldNote = "HISTORICAL-PRIVATE-NOTE-NID";
        const string autoNote = "AUTO-PRIVATE-NOTE-NID";
        const string safeDetail = "Approved 1 of 1";

        await SeedAsync();

        try
        {
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider
                    .GetRequiredService<IManagerDb>();

                var proposal = await db.Proposals.SingleAsync(
                    p => p.ManagerNote == ProposalSentinel);

                var entries = new[]
                {
                    new ApprovalAuditEntry
                    {
                        ProposalId = proposal.Id,
                        JobCardId = proposal.JobCardId,
                        ActorRole = Roles.Manager,
                        ActorId = DemoIds.Manager,
                        Action = "Sent to customer",
                        Detail = oldNote,
                        At = DateTime.UtcNow
                    },
                    new ApprovalAuditEntry
                    {
                        ProposalId = proposal.Id,
                        JobCardId = proposal.JobCardId,
                        ActorRole = "AutoPilot",
                        ActorId = DemoIds.Manager,
                        Action = "Sent to customer (Auto mode)",
                        Detail = autoNote,
                        At = DateTime.UtcNow
                    },
                    new ApprovalAuditEntry
                    {
                        ProposalId = proposal.Id,
                        JobCardId = proposal.JobCardId,
                        ActorRole = Roles.Customer,
                        ActorId = DemoIds.CustomerKavitha,
                        Action = "Customer answered",
                        Detail = safeDetail,
                        At = DateTime.UtcNow
                    }
                };

                db.ApprovalAudit.AddRange(entries);
                await db.SaveChangesAsync();
            }

            using var customer = await ClientAsync(
                DemoIds.CustomerKavitha,
                Roles.Customer,
                "Kavitha");

            var response = await customer.GetAsync(
                $"/api/v1/customer/jobs/{DemoIds.JobKavithaToday}");

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);

            var body = await response.Content.ReadAsStringAsync();

            Assert.DoesNotContain(oldNote, body);
            Assert.DoesNotContain(autoNote, body);
            Assert.DoesNotContain(ProposalSentinel, body);
            Assert.Contains(safeDetail, body);

            using var manager = await ClientAsync(
                DemoIds.Manager,
                Roles.Manager,
                "Manager");

            var staffResponse = await manager.GetAsync(
                $"/api/v1/manager/jobs/{DemoIds.JobKavithaToday}");

            Assert.Equal(HttpStatusCode.OK, staffResponse.StatusCode);

            var staffBody = await staffResponse.Content.ReadAsStringAsync();

            Assert.Contains(oldNote, staffBody);
            Assert.Contains(autoNote, staffBody);
            Assert.Contains(ProposalSentinel, staffBody);
        }
        finally
        {
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider
                    .GetRequiredService<IManagerDb>();

                var proposalIds = await db.Proposals
                    .Where(p => p.ManagerNote == ProposalSentinel)
                    .Select(p => p.Id)
                    .ToListAsync();

                var entries = await db.ApprovalAudit
                    .Where(a => proposalIds.Contains(a.ProposalId))
                    .ToListAsync();

                db.ApprovalAudit.RemoveRange(entries);
                await db.SaveChangesAsync();
            }

            await CleanupAsync();
        }
    }

    [Fact]
    public async Task Customer_declined_change_request_preserves_reason()
    {
        await SeedAsync();

        try
        {
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider
                    .GetRequiredService<IManagerDb>();

                var seededChange = await db.ChangeRequests.SingleAsync(
                    c => c.ManagerNote == ChangeSentinel);

                seededChange.Decline(ChangeSentinel, DateTime.UtcNow);

                await db.SaveChangesAsync();
            }

            using var customer = await ClientAsync(
                DemoIds.CustomerKavitha,
                Roles.Customer,
                "Kavitha");

            var response = await customer.GetAsync(
                $"/api/v1/customer/jobs/{DemoIds.JobKavithaToday}");

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);

            var detail = await response.Content
                .ReadFromJsonAsync<JobDetailDto>(Web);

            Assert.NotNull(detail);

            var change = Assert.Single(
                detail.ChangeRequests,
                c => c.Number == "CR-TEST-3A91");

            Assert.Equal("Declined", change.Status);
            Assert.Equal(ChangeSentinel, change.ManagerNote);
        }
        finally
        {
            await CleanupAsync();
        }
    }

}
