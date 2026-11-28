import {
  isKnownInvoiceStatus,
  isKnownIssueSeverity,
  isKnownJobStatus,
  isTerminalJobStatus,
  JOB_CARDS_LIST_LIMIT,
} from '../../job-cards/models/job-card.model';

import type {
  InvoiceDto,
  IssueDto,
  JobDetailDto,
  JobSummaryDto,
} from '../../job-cards/models/job-card.model';

import type { ProposalDto } from '../../fixproof-review/models/fixproof.model';

import { isKnownProposalStatus } from '../../fixproof-review/utils/fixproof-pricing.util';
import { formatAuthoritativeMoney } from '../../fixproof-review/utils/approval-status.util';

import type {
  EvidenceFindingView,
  EvidenceInvoiceView,
  EvidenceJobView,
  EvidenceProposalView,
  ServiceHistoryEntry,
  VehicleListItem,
} from '../models/vehicle.model';

const VEHICLE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMPTY_VEHICLE_ID = '00000000-0000-0000-0000-000000000000';

export function isVehicleId(
  value: string | null | undefined,
): value is string {
  return (
    typeof value === 'string' &&
    VEHICLE_ID_PATTERN.test(value) &&
    value.toLowerCase() !== EMPTY_VEHICLE_ID
  );
}

export function isBoundedJobList(length: number): boolean {
  return length >= JOB_CARDS_LIST_LIMIT;
}

export function activityTimestamp(job: JobSummaryDto): string {
  return job.completedAt ?? job.startedAt ?? job.createdAt;
}

function compareJobs(left: JobSummaryDto, right: JobSummaryDto): number {
  const byActivity = activityTimestamp(right).localeCompare(
    activityTimestamp(left),
  );

  if (byActivity !== 0) {
    return byActivity;
  }

  return right.number.localeCompare(left.number);
}

function preferredJob(
  current: JobSummaryDto,
  candidate: JobSummaryDto,
): JobSummaryDto {
  return compareJobs(candidate, current) < 0 ? candidate : current;
}

/** One row per job id. A repeated id must not inflate history or vehicle counts. */
function dedupeJobs(jobs: readonly JobSummaryDto[]): JobSummaryDto[] {
  const byId = new Map<string, JobSummaryDto>();

  for (const job of jobs) {
    if (typeof job.id !== 'string' || job.id.trim().length === 0) {
      continue;
    }

    const key = job.id.toLowerCase();
    const existing = byId.get(key);
    byId.set(key, existing ? preferredJob(existing, job) : job);
  }

  return [...byId.values()];
}

export function aggregateVehicles(
  jobs: readonly JobSummaryDto[],
): readonly VehicleListItem[] {
  const groups = new Map<string, JobSummaryDto[]>();

  for (const job of dedupeJobs(jobs)) {
    if (!isVehicleId(job.vehicleId)) {
      continue;
    }

    const key = job.vehicleId.toLowerCase();
    const group = groups.get(key);

    if (group) {
      group.push(job);
    } else {
      groups.set(key, [job]);
    }
  }

  const vehicles: VehicleListItem[] = [];

  for (const group of groups.values()) {
    const ordered = [...group].sort(compareJobs);
    const latest = ordered[0];
    const labels = new Set(ordered.map(job => job.vehicleLabel));
    const customers = new Set(
      ordered.map(job => job.customerId.toLowerCase()),
    );

    vehicles.push({
      vehicleId: latest.vehicleId,
      vehicleLabel: latest.vehicleLabel,
      customerId: latest.customerId,
      customerName: latest.customerName,
      jobCount: ordered.length,
      activeJobCount: ordered.filter(job => !isTerminalJobStatus(job.status))
        .length,
      latestJobId: latest.id,
      latestJobNumber: latest.number,
      latestJobStatus: latest.status,
      latestActivityAt: activityTimestamp(latest),
      labelConsistent: labels.size === 1,
      customerConsistent: customers.size === 1,
    });
  }

  return vehicles.sort((left, right) => {
    const byActivity = right.latestActivityAt.localeCompare(
      left.latestActivityAt,
    );

    if (byActivity !== 0) {
      return byActivity;
    }

    return left.vehicleLabel.localeCompare(right.vehicleLabel);
  });
}

export function buildServiceHistory(
  jobs: readonly JobSummaryDto[],
  vehicleId: string,
): readonly ServiceHistoryEntry[] {
  if (!isVehicleId(vehicleId)) {
    return [];
  }

  const key = vehicleId.toLowerCase();

  return dedupeJobs(jobs)
    .filter(
      job => isVehicleId(job.vehicleId) && job.vehicleId.toLowerCase() === key,
    )
    .sort(compareJobs)
    .map(job => {
      const serviceDateSource = job.completedAt
        ? 'completedAt'
        : job.startedAt
          ? 'startedAt'
          : 'createdAt';

      return {
        jobId: job.id,
        jobNumber: job.number,
        vehicleId: job.vehicleId,
        vehicleLabel: job.vehicleLabel,
        customerId: job.customerId,
        customerName: job.customerName,
        status: job.status,
        statusKnown: isKnownJobStatus(job.status),
        complaint: job.complaint,
        serviceDate: activityTimestamp(job),
        serviceDateSource,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
        mechanicName: job.mechanicName,
      };
    });
}

function toFinding(issue: IssueDto): EvidenceFindingView {
  return {
    id: issue.id,
    component: issue.component,
    findingEn: issue.findingEn,
    findingTa: issue.findingTa,
    recommendationEn: issue.recommendationEn,
    recommendationTa: issue.recommendationTa,
    severity: issue.severity,
    severityKnown: isKnownIssueSeverity(issue.severity),
    reportVersion: issue.reportVersion,
    confirmedAt: issue.confirmedAt,
    attachmentCount: issue.mediaUrls.length,
    mediaPreviewDisabled: true,
  };
}

function toProposal(proposal: ProposalDto): EvidenceProposalView {
  return {
    id: proposal.id,
    status: proposal.status,
    statusKnown: isKnownProposalStatus(proposal.status),
    totalFormatted: formatAuthoritativeMoney(proposal.total),
    jobNumber: proposal.jobNumber,
  };
}

function toInvoice(invoice: InvoiceDto): EvidenceInvoiceView {
  return {
    number: invoice.number,
    status: invoice.status,
    statusKnown: isKnownInvoiceStatus(invoice.status),
    totalFormatted: formatAuthoritativeMoney(invoice.total),
    issuedAt: invoice.issuedAt,
  };
}

/**
 * Projects job detail into evidence metadata. Media URLs are counted
 * and then dropped. They are never copied into the view model.
 */
export function toEvidenceJobView(detail: JobDetailDto): EvidenceJobView {
  return {
    jobId: detail.job.id,
    jobNumber: detail.job.number,
    vehicleId: detail.job.vehicleId,
    vehicleLabel: detail.job.vehicleLabel,
    findings: detail.issues.map(toFinding),
    proposals: detail.proposals.map(toProposal),
    invoice: detail.invoice ? toInvoice(detail.invoice) : null,
  };
}

export function sameVehicle(
  left: string,
  right: string,
): boolean {
  return left.toLowerCase() === right.toLowerCase();
}
