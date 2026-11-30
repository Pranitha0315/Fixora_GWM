import type { JobSummaryDto } from '../../job-cards/models/job-card.model';
import type { JobCardsErrorResolution } from '../../job-cards/models/job-card.model';

/**
 * Manager Web vehicle projection.
 *
 * There is no GET /api/v1/manager/vehicles contract. Vehicle identity
 * available to staff is JobSummaryDto.vehicleId and vehicleLabel
 * (WorkshopDtos.cs). Make, model, year and type exist only on the
 * customer VehicleSummary and are not returned by the manager jobs API.
 * They are intentionally absent here.
 *
 * Service history is the subset of the bounded job list
 * (JobService.ListAsync Take(200), activeOnly=false) whose vehicleId
 * matches. It is not ServiceHistoryDto, which is customer-scoped.
 */

export interface VehicleListItem {
  readonly vehicleId: string;
  readonly vehicleLabel: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly jobCount: number;
  readonly activeJobCount: number;
  readonly latestJobId: string;
  readonly latestJobNumber: string;
  readonly latestJobStatus: string;
  readonly latestActivityAt: string;
  readonly labelConsistent: boolean;
  readonly customerConsistent: boolean;
}

export type ServiceDateSource = 'completedAt' | 'startedAt' | 'createdAt';

export interface ServiceHistoryEntry {
  readonly jobId: string;
  readonly jobNumber: string;
  readonly vehicleId: string;
  readonly vehicleLabel: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly status: string;
  readonly statusKnown: boolean;
  readonly complaint: string | null;
  readonly serviceDate: string;
  readonly serviceDateSource: ServiceDateSource;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly mechanicName: string | null;
}

export interface EvidenceFindingView {
  readonly id: string;
  readonly component: string;
  readonly findingEn: string;
  readonly findingTa: string;
  readonly recommendationEn: string;
  readonly recommendationTa: string;
  readonly severity: string;
  readonly severityKnown: boolean;
  readonly reportVersion: number;
  readonly confirmedAt: string;
  readonly attachmentCount: number;
  readonly mediaPreviewDisabled: true;
}

export interface EvidenceProposalView {
  readonly id: string;
  readonly status: string;
  readonly statusKnown: boolean;
  readonly totalFormatted: string | null;
  readonly jobNumber: string;
}

export interface EvidenceInvoiceView {
  readonly number: string;
  readonly status: string;
  readonly statusKnown: boolean;
  readonly totalFormatted: string | null;
  readonly issuedAt: string;
}

export interface EvidenceJobView {
  readonly jobId: string;
  readonly jobNumber: string;
  readonly vehicleId: string;
  readonly vehicleLabel: string;
  readonly findings: readonly EvidenceFindingView[];
  readonly proposals: readonly EvidenceProposalView[];
  readonly invoice: EvidenceInvoiceView | null;
}

export type EvidencePhase =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'error'
  | 'mismatch';

export interface EvidenceLoadState {
  readonly phase: EvidencePhase;
  readonly error: JobCardsErrorResolution | null;
  readonly record: EvidenceJobView | null;
}

export interface VehicleJobSource {
  readonly jobs: readonly JobSummaryDto[];
  readonly bounded: boolean;
}
