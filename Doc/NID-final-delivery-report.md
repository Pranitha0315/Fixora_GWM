# FIXORA NID delivery report

1 December 2026, Sri Lanka time. The 27-row matrix uses the original Task Tracker wording and maps the checks to BRD v2.0, the tracker E2E gates, the BookingAudit and Gemini handoffs, and current repository evidence. Baseline suite results establish the listed assertions. Release acceptance also includes separate live environment and client checks.

## Readiness

**2 verified documentation deliverables, 23 awaiting review or acceptance, and 2 awaiting live Gemini verification.** The workbook retains 2 Done and 25 Review. Only Nidhushiya's 27 evidence cells were updated, with a dated backup.

This session clarified the contract and strengthened realtime privacy, inventory and Advisor regression coverage. Existing NID changes at `61e6de8` protect historical and Auto mode audit notes and preserve the customer decline reason. Earlier NID work provided contract documentation, integration and authorization changes, and regression tests. Core BookingAudit production fixes were supplied by Thanujan. The latest Host middleware, broader workshop services, and client changes are teammate work. The audit found no further production change that could be made within the assigned ownership and confirmed product behavior.

## Verification

| Scope | Result |
| --- | --- |
| Baseline at `61e6de8` | .NET 10.0.404 restore and Host build passed. Build had 0 warnings and 0 errors. Privacy 7 passed, 0 failed, 0 skipped. Full regression 351 passed, 0 failed, 0 skipped. |
| Loopback realtime | All five flows passed with UTF-8 output. Approval and idempotent release, change request forward/acknowledge, SOS, booking capacity and unconfirmed FixProof draft privacy. |
| Loopback Auto mode | 20 assertions passed across manager presence, automated routing, booking, SOS, hold limits and away takeover. |
| OpenAPI | 123 paths in both the live contract and snapshot. The server URL was the only JSON difference. |
| Previous integrated archive, `develop` `6d1d0c1` | 351 passed, 0 failed, 0 skipped after a temporary SDK-file correction. |
| Final local regression | 382 passed, 0 failed, 0 skipped. |
| Final integrated regression | 382 passed, 0 failed, 0 skipped. |
| Final Advisor coverage | Four confidence-floor and simulated provider-error tests passed. |
| Earlier targeted integrated archive, `develop` `7494afd` | 15 Host smoke, hub and realtime approval tests passed, 0 failed, 0 skipped after a temporary SDK-file correction. |
| Current local patch | 15 targeted tests passed, 0 failed, 0 skipped. The new case verifies customer decline reason, staff status delivery and mechanic exclusion. |
| Live Gemini | No authorized key found in the Host local override or supported environment settings. Baseline tests verify Tamil/English fallback inputs, empty/oversized audio, provider exception/timeout, manual/template drafts, confirmation and pre-confirmation privacy. Live Tamil/English transcription and live draft generation remain blocked. |

Backend tests used in-memory fixtures and an isolated randomly named LocalDB invitation database. SQL Server 2022 demo acceptance, live media expiry, browser and mobile acceptance, and DriveSense replay remain separate.

## Git and team coordination

Fetched `develop` at `7494afd`. `nid-work` remains at `61e6de8` and is even with its remote, 4 commits ahead and 200 behind `develop`. The conflict-free simulated merge produced tree `cceee0b75571203efa1ba5fb970b554e84de4c64`. The incoming delta touches development HTTP cancellation middleware, Manager browser API URL and auth interceptors, and mobile devtools. It has no file overlap with today's changes. The latest integrated full regression against develop 7494afd passed all 382 tests with the local test additions. The target's extra opening object in `global.json` still prevents normal SDK startup. Only the temporary archives were corrected. PR #28 is open and GitHub reports CLEAN with no review decision.

- **Nidhushiya** ? Present the privacy, inventory and Advisor regression evidence for review.
- **Thanujan** ? address WalkIn CapacityLock and the target SDK file. Coordinate on Confirm/CheckIn timing, invitation policy and live provider setup.
- **Koopija** ? verify customer decline display, mobile API and DriveSense replay.
- **Kabishan** ? verify mechanic routing, voice/manual fallback and SOS map privacy on device.
- **Narmatha** ? verify Manager browser realtime and incoming URL/interceptor changes.
- **Praneetha** ? coordinate SQL/demo acceptance and PR #28 sign-off.

## Modified files

- `Doc/architecture/cross-app-contracts.md`
- `Doc/NID-final-delivery-report.md` (new)
- `Fixora.SharedBackend/tests/Fixora.tests/Integration/AdvisorBriefingHttpTests.cs`
- `Fixora.SharedBackend/tests/Fixora.tests/Integration/ApprovalDecideReleaseHttpTests.cs`
- `Fixora.SharedBackend/tests/Fixora.tests/Integration/ProposalNoteRealtimeVisibilityTests.cs`
- `Fixora.SharedBackend/tests/Fixora.tests/Domain/AdvisorDetectorBoundaryTests.cs` (new)
- `Fixora.SharedBackend/tests/Fixora.tests/Integration/AdvisorFinalCoverageTests.cs` (new)

The external Excel tracker was updated with backups.
Only 27 NID evidence cells were changed.
Official statuses remain 2 Done and 25 Review.

Existing untracked files were preserved.
Git whitespace checks passed.

Suggested commit message

```text
[FX13-D11-NID-2][FX13-D12-NID-1][FX13-D12-NID-2][FX13-RT-02] Finalize backend regression coverage and delivery evidence
```

## PR #28 description draft

### Summary

- Apply role-specific HTTP and SignalR projections for proposal manager notes and change-request instructions.
- Redact historical and Auto mode proposal audit details containing internal instructions.
- Preserve customer-facing decline reasons and exclude mechanics from decline broadcasts.
- Verify customer, manager and mechanic visibility with HTTP and realtime regressions.

- Extend inventory stock-consumption and duplicate-release regression coverage.
- Verify all seven Advisor detector boundaries and the confidence floor.
- Verify Advisor action authorization, linked entities and simulated outcomes.
- Verify grounded Advisor fallback for simulated Gemini HTTP 429 and 503 responses.

### Validation and review

Final local and integrated regressions each passed 382/382 tests with zero failures or skips. All five loopback realtime flows and 20 Auto mode assertions passed in earlier verification. OpenAPI differed only in the server URL. The integrated develop snapshot was 7494afd, with a temporary SDK-file correction confined to the test archive. Merge simulation passed and no incoming file overlap was detected.

Request review from the relevant Manager application and client owners before merge. Track live Gemini, seeded device and SQL acceptance, and the target SDK correction with their owners.

## Responsibility matrix

| Task | Original requirement | Acceptance checks | Implementation evidence | Test evidence and result | Tracker commit / PR evidence | Current status | Tracker status | Dependency or acceptance remaining |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FX13-D01-NID-1 | Map BRD workflows to cross-app contract list and acceptance gates | Map BRD workflows to routes, DTOs and acceptance gates. Record unresolved mismatches. | [cross-app-contracts.md](../Doc/architecture/cross-app-contracts.md) | [ContractMismatchCharacterizationTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ContractMismatchCharacterizationTests.cs) Listed .NET suites included in the 351-pass baseline. | cc01811, 0cf156c | Fully implemented and verified | Done | Contract deliverable accepted in tracker. |
| FX13-D01-NID-2 | Define customer/mechanic/manager ownership and no-duplicate write rules | Document write ownership and duplicate-write rules for the three roles. | [cross-app-contracts.md](../Doc/architecture/cross-app-contracts.md) | [ContractMismatchCharacterizationTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ContractMismatchCharacterizationTests.cs) Listed .NET suites included in the 351-pass baseline. | 05c2e4d | Fully implemented and verified | Done | Contract deliverable accepted in tracker. |
| FX13-D02-NID-1 | Implement manager-issued mechanic invite + 7-day validation | Manager issues a seven-day invite. Enforce expiry and omit tokens from listings. | [StaffServices.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Jobs/Staff/StaffServices.cs), [MechanicAuthService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/Auth/MechanicAuthService.cs) | [MechanicInvitationHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/MechanicInvitationHttpTests.cs), [InvitationValidationTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/InvitationValidationTests.cs), [InvitationListingTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/InvitationListingTests.cs) Listed .NET suites included in the 351-pass baseline. | 0ce7c51, c736a85 | Review or acceptance pending | Review | Team acceptance. |
| FX13-D02-NID-2 | Build mechanic accept-invite, account binding and revocation handling | Bind on acceptance once, preserve existing binding and reject revocation. | [MechanicAuthService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/Auth/MechanicAuthService.cs) | [InvitationAcceptanceTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/InvitationAcceptanceTests.cs), [InvitationRevocationTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/InvitationRevocationTests.cs), [InvitationAtomicAcceptanceTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/InvitationAtomicAcceptanceTests.cs) Listed .NET suites included in the 351-pass baseline. | f0f1dbb, 81b7071, 1d2e89a, 454a063, ce3341d | Review or acceptance pending | Review | Team decision on signed-in, email-bound acceptance. |
| FX13-D03-NID-1 | Implement mechanic assigned job queries, transitions and visibility | Return assigned jobs and enforce mechanic transition and visibility rules. | [MechanicJobService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/Jobs/MechanicJobService.cs) | [JobCardMechanicVisibilityAndTransitionTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/JobCardMechanicVisibilityAndTransitionTests.cs), [MechanicProgressCompleteHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/MechanicProgressCompleteHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | 9afb8c4 | Review or acceptance pending | Review | Team acceptance. |
| FX13-D03-NID-2 | Implement manager job cards, assignment events and service-history linkage | Assign a mechanic, emit assignment events and link completed jobs to history. | [JobService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Jobs/JobService.cs) | ManagerJobAssignmentAndServiceHistoryHttpTests, [ManagerJobAssignmentAndServiceHistoryTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/ManagerJobAssignmentAndServiceHistoryTests.cs) Listed .NET suites included in the 351-pass baseline. | 41f51ca, 562da78, 77a2a2c, 0785413 | Review or acceptance pending | Review | Team acceptance. |
| FX13-D04-NID-1 | Connect confirmed bookings → job creation and customer status events | Trace confirmed booking and CheckIn through job linkage and customer status. | [BookingService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Bookings/BookingService.cs), [JobService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Jobs/JobService.cs) | [BookingConfirmCheckInHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/BookingConfirmCheckInHttpTests.cs), [BookingConfirmCheckInJobLinkageTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/BookingConfirmCheckInJobLinkageTests.cs) Listed .NET suites included in the 351-pass baseline. | 4a58651 | Review or acceptance pending | Review | Team decision on whether to change current job creation timing. |
| FX13-D04-NID-2 | Implement booking reschedule/cancel, notification and concurrency tests | Reschedule and cancel with notification, capacity checks and conflict handling. | [BookingService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Bookings/BookingService.cs) | [BookingCancelRescheduleHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/BookingCancelRescheduleHttpTests.cs), [BookingAuditFixTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/BookingAuditFixTests.cs), [BookingRescheduleCancelConcurrencyTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/BookingRescheduleCancelConcurrencyTests.cs) Listed .NET suites included in the 351-pass baseline. | 2fd97fb, 6cce9fe | Review or acceptance pending | Review | Shared SQL booking concurrency and distinct Thanujan-owned WalkIn CapacityLock gap. |
| FX13-D05-NID-1 | Implement queue recalculation triggers on delays and walk-ins | Delays and walk-ins trigger queue recalculation. | [QueueService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Jobs/QueueService.cs), [JobService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Jobs/JobService.cs), [BookingService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Bookings/BookingService.cs) | [QueueRecalculationTriggerTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/QueueRecalculationTriggerTests.cs), [WalkInAndJobActionHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/WalkInAndJobActionHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | c95a8f0 | Review or acceptance pending | Review | Team acceptance. |
| FX13-D05-NID-2 | Implement realtime projection/permissions for mechanic and customer ETA | Project indicative ETA to authorized customers and mechanics and deliver queue updates. | [QueueService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Jobs/QueueService.cs), [FixoraHub.cs](../Fixora.SharedBackend/src/Shared/Fixora.Shared.Infrastructure/Realtime/FixoraHub.cs) | [QueueUpdatedRealtimeDeliveryTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/QueueUpdatedRealtimeDeliveryTests.cs), [QueueEtaRealtimePermissionHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/QueueEtaRealtimePermissionHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | c6ffbb0, 10a2746, 916eb23, bfb8ab3 | Review or acceptance pending | Review | Team acceptance. |
| FX13-D06-NID-1 | Implement Tamil/English STT adapter and transcription error handling | Accept Tamil and English inputs, reject empty and oversized audio and support manual entry on STT failure. | [GeminiProviders.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Infrastructure/Ai/GeminiProviders.cs), [FixProofCaptureService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/FixProof/FixProofCaptureService.cs) | [FixProofTranscribeHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/FixProofTranscribeHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | a5a3373, d318253, 65494b7 | External dependency blocked | Review | Eight HTTP cases in the baseline cover the offline/error contract. Live Tamil and English need an authorized key and demo recordings. |
| FX13-D06-NID-2 | Implement JSON-schema LLM draft, manual fallback and mechanic confirmation | Generate structured drafts, preserve manual/template fallback and require mechanic confirmation before publication. | [GeminiProviders.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Infrastructure/Ai/GeminiProviders.cs), [FixProofCaptureService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/FixProof/FixProofCaptureService.cs) | [FixProofDraftConfirmHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/FixProofDraftConfirmHttpTests.cs), [DemoSeedAndHostSmokeHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/DemoSeedAndHostSmokeHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | fcc378c | External dependency blocked | Review | Six draft HTTP cases in the baseline plus realtime Flow E. Live AI output needs an authorized key. |
| FX13-D07-NID-1 | Implement proposed repair item creation and pricing by workshop | Create repair items and let workshop staff price before forwarding. Enforce role, quantity and price rules. | [ApprovalWorkflowService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Approvals/ApprovalWorkflowService.cs), [FixProofCaptureService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/FixProof/FixProofCaptureService.cs) | [FixProofProposalPricingHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/FixProofProposalPricingHttpTests.cs), [ProposalChangeRequestNoteVisibilityTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ProposalChangeRequestNoteVisibilityTests.cs) Listed .NET suites included in the 351-pass baseline. | 103aac6 | Review or acceptance pending | Review | Team acceptance. |
| FX13-D07-NID-2 | Connect customer approval decision to mechanic allowed-job items | Apply idempotent customer decisions and expose only released approved work to the mechanic. | [ApprovalWorkflowService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Approvals/ApprovalWorkflowService.cs), [MechanicJobService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/Jobs/MechanicJobService.cs) | [ApprovalDecideReleaseHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ApprovalDecideReleaseHttpTests.cs), [ProposalNoteRealtimeVisibilityTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ProposalNoteRealtimeVisibilityTests.cs), [realtime_e2e.py](../Fixora.SharedBackend/tests/e2e/realtime_e2e.py) Listed .NET suites included in the 351-pass baseline. | 968ba54, 61e6de8 / PR #28 | Review or acceptance pending | Review | Flow A and Auto mode passed. PR privacy review pending. |
| FX13-D08-NID-1 | Implement published evidence, expiry URLs and vehicle history mapping | Publish confirmed evidence, use expiring media URLs and map evidence into vehicle history. | [FixProofCaptureService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/FixProof/FixProofCaptureService.cs), [CustomerWorkshopService.cs](../Fixora.SharedBackend/src/Customer/Fixora.Customer.Application/Workshop/CustomerWorkshopService.cs) | [EvidencePassportHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/EvidencePassportHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | b6b62ea | Review or acceptance pending | Review | Live storage expiry evidence remains open. |
| FX13-D08-NID-2 | Implement opted-in vehicle hints for mechanic job view | Show eligible opted-in vehicle hints in the assigned mechanic view. | [DriveSenseService.cs](../Fixora.SharedBackend/src/Customer/Fixora.Customer.Application/DriveSense/DriveSenseService.cs), [MechanicJobService.cs](../Fixora.SharedBackend/src/Mechanic/Fixora.Mechanic.Application/Jobs/MechanicJobService.cs) | [DriveSenseHintHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/DriveSenseHintHttpTests.cs), [DriveSenseTripsPrivacyHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/DriveSenseTripsPrivacyHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | 85d7fcd | Review or acceptance pending | Review | Team acceptance. |
| FX13-D09-NID-1 | Implement loyalty ledger, weekly score rewards and garage-only cap | Record weekly score rewards in the ledger, enforce garage-only use and the discount cap. | [DriveSenseService.cs](../Fixora.SharedBackend/src/Customer/Fixora.Customer.Application/DriveSense/DriveSenseService.cs), [BillingService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Billing/BillingService.cs) | [DriveSenseLoyaltyHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/DriveSenseLoyaltyHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | fde1005 | Review or acceptance pending | Review | Team acceptance. |
| FX13-D09-NID-2 | Implement maintenance suggestion notification and booking attribution | Notify for maintenance suggestions and retain suggestion attribution when booking. | [DriveSenseService.cs](../Fixora.SharedBackend/src/Customer/Fixora.Customer.Application/DriveSense/DriveSenseService.cs), [BookingService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Bookings/BookingService.cs) | [DriveSenseSuggestionHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/DriveSenseSuggestionHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | a8ee013 | Review or acceptance pending | Review | Client replay gate G-12 remains open. |
| FX13-D10-NID-1 | Implement mechanic SOS alerts and customer real-time status projection | Return an idempotent server receipt, alert staff/mechanic and project status to customer. | [SosService.cs](../Fixora.SharedBackend/src/Customer/Fixora.Customer.Application/Sos/SosService.cs), [AutoPilotService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Control/AutoPilotService.cs) | [SosLifecycleHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/SosLifecycleHttpTests.cs), [SosRealtimePrivacyTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/SosRealtimePrivacyTests.cs), [realtime_e2e.py](../Fixora.SharedBackend/tests/e2e/realtime_e2e.py) Listed .NET suites included in the 351-pass baseline. | e645bf6 | Review or acceptance pending | Review | Flow C and Auto mode passed. Team acceptance pending. |
| FX13-D10-NID-2 | Attach consented recent DriveSense context and safe location access | Attach consented recent DriveSense context and redact closed coordinates from mechanic HTTP and realtime. | [SosService.cs](../Fixora.SharedBackend/src/Customer/Fixora.Customer.Application/Sos/SosService.cs), [Gateways.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Gateways/Gateways.cs), [Gateways.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Contracts/Gateways.cs) | [SosMechanicLocationPrivacyHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/SosMechanicLocationPrivacyHttpTests.cs), [SosRealtimePrivacyTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Domain/SosRealtimePrivacyTests.cs) Listed .NET suites included in the 351-pass baseline. | 3b3dcf3 | Review or acceptance pending | Review | Team acceptance. |
| FX13-D11-NID-1 | Connect completed jobs → invoice; unpaid invoice reminder action | Create invoices from completed jobs and restrict unpaid reminder actions to staff. | [BillingService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Billing/BillingService.cs), [JobService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Jobs/JobService.cs) | [BillingInvoiceHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/BillingInvoiceHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | d89bc89 | Review or acceptance pending | Review | Demo acceptance of the complete job-to-reminder path. |
| FX13-D11-NID-2 | Connect approved repair parts usage → stock and reorder events | Connect approved repair-part consumption to stock and reorder events. Enforce staff authorization. | [InventoryService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Inventory/InventoryService.cs), [ApprovalWorkflowService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Approvals/ApprovalWorkflowService.cs) | [InventoryPartsHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/InventoryPartsHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | 49b2ab5, e885aec, 0b20b8e, 0efd189, 7b1aebf | Review or acceptance pending | Review | Approved-item stock consumption, duplicate prevention and low-stock notification verified. Release acceptance remains pending. |
| FX13-D12-NID-1 | Implement seven deterministic insight detectors, thresholds and confidence | Verify all seven deterministic detectors, threshold boundaries and confidence against the BRD. | [Detectors.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Advisor/Detectors.cs), [AdvisorService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Advisor/AdvisorService.cs) | [AdvisorBriefingHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/AdvisorBriefingHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | 1cd0dd9 | Review or acceptance pending | Review | Seven detector boundaries and direct confidence-floor tests for samples one and two passed. Team acceptance pending. |
| FX13-D12-NID-2 | Implement one-tap actions, action outcomes and grounded chat/TTS fallback | Verify one-tap actions, recorded outcomes and grounded chat/TTS fallback. | [AdvisorService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Advisor/AdvisorService.cs), [GeminiAdvisorAi.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Infrastructure/Ai/GeminiAdvisorAi.cs) | [AdvisorBriefingHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/AdvisorBriefingHttpTests.cs), [DemoSeedAndHostSmokeHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/DemoSeedAndHostSmokeHttpTests.cs) Listed .NET suites included in the 351-pass baseline. | 1cd0dd9, 1d51f44, edfc670 | Review or acceptance pending | Review | OrderParts and CreatePromo actions, linked entities, simulated outcomes and Gemini HTTP 429/503 fallback verified. Live provider and TTS acceptance remain open. |
| FX13-D13-NID-1 | Run three-API end-to-end scenarios and resolve event/contract mismatch | Exercise the three API roles and reconcile HTTP/OpenAPI/realtime contract differences. | [Program.cs](../Fixora.SharedBackend/src/Host/Fixora.Host/Program.cs), [cross-app-contracts.md](../Doc/architecture/cross-app-contracts.md) | [ContractMismatchCharacterizationTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ContractMismatchCharacterizationTests.cs), [RealtimeApprovalFlowTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/RealtimeApprovalFlowTests.cs), [realtime_e2e.py](../Fixora.SharedBackend/tests/e2e/realtime_e2e.py), [automode_e2e.py](../Fixora.SharedBackend/tests/e2e/automode_e2e.py) Five realtime flows and 20 Auto mode assertions passed. Final local and integrated full regressions each passed 382 tests. | 34d2509, dc53c65 | Review or acceptance pending | Review | Backend flows passed. Device, manager browser and SQL Server 2022 demo gates remain open. |
| FX13-D13-NID-2 | Seed FixProof/DriveSense/SOS/Advisor demo data and harden fallback flows | Seed FixProof, DriveSense, SOS and Advisor and verify key-free fallbacks. | [CustomerSeeder.cs](../Fixora.SharedBackend/src/Customer/Fixora.Customer.Infrastructure/Persistence/CustomerSeeder.cs), MechanicSeeder.cs, [ManagerSeeder.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Infrastructure/Persistence/ManagerSeeder.cs) | [DemoSeedAndHostSmokeHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/DemoSeedAndHostSmokeHttpTests.cs), [realtime_e2e.py](../Fixora.SharedBackend/tests/e2e/realtime_e2e.py), [automode_e2e.py](../Fixora.SharedBackend/tests/e2e/automode_e2e.py) Listed .NET suites included in the 351-pass baseline. | 95f4fbf | Review or acceptance pending | Review | Release-environment demo sign-off pending. |
| FX13-RT-02 | Change request route customer → manager (forward / decline) → mechanic acknowledge | Route customer request to manager. Forward goes to mechanic, decline reason goes to customer, acknowledgement goes to staff and customer. | [ChangeRequestService.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Approvals/ChangeRequestService.cs), [WorkshopReadModel.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Common/WorkshopReadModel.cs), [Gateways.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Application/Gateways/Gateways.cs), [Gateways.cs](../Fixora.SharedBackend/src/Manager/Fixora.Manager.Contracts/Gateways.cs) | [ChangeRequestRouteHttpTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ChangeRequestRouteHttpTests.cs), [ProposalChangeRequestNoteVisibilityTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ProposalChangeRequestNoteVisibilityTests.cs), [ProposalNoteRealtimeVisibilityTests.cs](../Fixora.SharedBackend/tests/Fixora.tests/Integration/ProposalNoteRealtimeVisibilityTests.cs), [realtime_e2e.py](../Fixora.SharedBackend/tests/e2e/realtime_e2e.py) 15 local targeted tests passed. Loopback Flow B passed. | d7fa833, 61e6de8 / PR #28 | Review or acceptance pending | Review | Flow B passed. PR #28 requires owner review. |

## Latest verification addendum - 2026-12-01

This section supersedes earlier test counts and verification descriptions.

- Local full backend regression: 382 passed, 0 failed, 0 skipped.
- Focused regression: 62 passed, 0 failed, 0 skipped.
- Integrated full regression: 382 passed, 0 failed, 0 skipped.
- Integrated test exit code: 0.
- NID HEAD: 61e6de8.
- Develop HEAD: 7494afd.
- Merge simulation: successful.
- Incoming overlap with seven relevant local files: none.
- SDK 10.0.404 correction applied only to temporary integration archive.

### Updated task evidence

- FX13-D11-NID-2: Approved repair release, stock consumption,
  duplicate release prevention, job completion without duplicate
  consumption and low-stock notification verified.
- FX13-D12-NID-1: Boundary tests covering all seven detectors passed.
  Severity, action type, sample size and evidence assertions passed.
  Existing briefing tests assert minimum sample size of two.
  Direct confidence-floor boundary tests passed for sample sizes one and two.
- FX13-D12-NID-2: OrderParts and CreatePromo authorization,
  duplicate-action prevention, linked entities and simulated outcomes
  verified. Grounded revenue, stock and no-key chat fallback passed.
  Simulated Gemini HTTP 429 and 503 grounded fallback tests passed. TTS remains open.
- FX13-RT-02: Customer decline reason and role-specific realtime
  visibility regression passed.

### Outstanding dependencies

Live Gemini requires an authorized API key.
TTS implementation was not found in the searched tracked files.
Develop global.json requires owner correction.
Device, browser, live media and SQL Server demo acceptance remain open.
PR #28 requires owner review and acceptance.

Official tracker status remains 2 Done and 25 Review.
No new commit, push or actual merge has been performed.



## Final backend verification - 2026-12-01

- Final local regression: 382/382 passed.
- Final integrated regression: 382/382 passed.
- Failed: 0. Skipped: 0.
- Builds succeeded without reported build warnings.
- AdvisorFinalCoverageTests: all four cases passed.
- Confidence sample size one rejected; sample size two accepted in the controlled fixture.
- Simulated Gemini HTTP 429 and 503 returned grounded revenue fallback.
- Inventory release, stock consumption and duplicate prevention verified.
- Advisor detector boundaries and tested action outcomes verified.
- Final Git merge simulation exit code: 0.
- No incoming file overlap across seven relevant files.
- Integrated develop snapshot: 7494afd.
- NID baseline: 61e6de8.
- Temporary SDK correction only.

The earlier 351-test and 378-test results are historical evidence.
The latest authoritative regression count is 382.

Remaining acceptance dependencies:
Live Gemini, TTS, target SDK correction, device/browser checks,
live media expiry, SQL Server demo acceptance and team approval.

Official tracker status: 2 Done, 25 Review.


## Remaining acceptance verification on 1 December 2026

Git verified nid-work at 34e0cc6 and fetched origin/develop at 439cb66. The two focused test files have no overlap with incoming teammate changes. The separately saved 11-file D02 review patch passed the read-only Git applicability check and remains unapplied pending shared backend owner approval. Its isolated runs passed 30 focused and 391 full cases, including nine real LocalDB tests. The integrated migration run passed 384 cases and stopped nine SQL cases at fixture setup because Appointment.UseLoyaltyPoints lacks a migration. The disposable model-schema integration passed all 393. These counts belong to the invitation prototype.

| Task | Verified in this session | Remaining acceptance |
| --- | --- | --- |
| FX13-D08-NID-1 | EvidencePassportHttpTests verifies the 15-minute preview deadline, a validly signed expired URL returning 404, tampered expiry and signature rejection, and renewed URL access to the same media bytes and MIME type. | Hosted storage or CDN expiry awaits a deployed environment. The repository wires local-disk signed media. |
| FX13-D09-NID-2 | DriveSenseSuggestionHttpTests exercises a fresh vehicle through consent and ownership, a 100-to-72 score, persisted trip and wear summary, customer-only maintenance notification, booking attribution and suggestion closure. | The fetched customer Flutter source has no call to the replay endpoint. Client wiring and device acceptance for G-12 remain with Koopija. |
| FX13-D12-NID-2 | Advisor text and grounded fallback tests passed, including simulated 429 and 503 provider responses. Source review on both refs found no Advisor synthesis provider, audio API, or Manager playback and delivery integration. | BR-SA-05 Tamil audio synthesis and delivery require shared backend and Manager client implementation. Live Gemini remains blocked. |

Working-branch regression with the two test edits passed 32 focused and 383 full tests with zero failures or skips. The D02 SQL suite remains excluded on this branch and is represented only by the isolated runs above. SQL Server 2022 remains externally unverified.

Updated the five corresponding NID evidence cells after backing up the workbook. The original 2 Done and 25 Review statuses and all other workbook cells were preserved. Repository edits are this report, EvidencePassportHttpTests.cs, and DriveSenseSuggestionHttpTests.cs.


## Final pre-commit replay rollover verification on 1 December 2026

The FX13-D09-NID-2 HTTP regression issues JWTs against wall time, then freezes the application clock. Sunday 23:59 UTC stays in the ending aggregation week. Monday 00:20 UTC yields a trip at exactly 00:00 UTC in the new week. Both cases assert the persisted timestamp, weekly aggregate date, distance, pothole count, score, notification and booking attribution. Only the test fixture changed. Device replay acceptance remains open.

Focused media and replay regression passed 14 tests. Full local regression passed 384 tests. The isolated integration of nid-work 34e0cc6 and origin/develop 439cb66 with the exact test edits passed 386 tests. All three runs had zero failures and skips. Merge simulation was conflict-free. The integrated archive used a temporary SDK manifest correction, and the original SDK manifest was preserved. The D02 review patch remains unapplied and its prior SQL evidence remains separate.

Appended evidence to the FX13-D09-NID-2 tracker cell after backing up the workbook. All other cells and styles were verified against the backup. Official statuses remain 2 Done and 25 Review.
