import type { StatusBadgeTone } from '../../../shared/components/status-badge/status-badge';

import type {
  AuditDto,
  ProposalDto,
  RepairItemDto,
} from '../models/fixproof.model';

import {
  formatCents,
  isKnownProposalStatus,
  isKnownRepairItemKind,
  isKnownRepairItemStatus,
  parseMoneyToCents,
} from './fixproof-pricing.util';

/**
 * Read-only approval status projection for Manager Web.
 *
 * Authoritative fields are ProposalDto / RepairItemDto / AuditDto
 * (Fixora.Manager.Contracts/WorkshopDtos.cs). There is no proposal-level
 * revision number in that contract. Item.version is the only revision
 * counter, and it is displayed as an item version.
 *
 * Audit action strings compared here are the exact literals written by
 * ApprovalWorkflowService.ReviseItemAsync:
 * - "Revised · needs approval again"
 * - "Revised within tolerance"
 */

export const APPROVAL_RESUBMISSION_AUDIT_ACTION =
  'Revised · needs approval again';

export const APPROVAL_TOLERANCE_AUDIT_ACTION =
  'Revised within tolerance';

const PROPOSAL_STATUS_LABELS: Readonly<Record<string, string>> = {
  PendingManagerReview: 'Pending manager review',
  ReturnedToMechanic: 'Returned to mechanic',
  AwaitingCustomer: 'Awaiting customer',
  CustomerResponded: 'Customer responded',
  ReleasedToMechanic: 'Released to mechanic',
  Cancelled: 'Cancelled',
};

const PROPOSAL_STATUS_TONES: Readonly<Record<string, StatusBadgeTone>> = {
  PendingManagerReview: 'warning',
  ReturnedToMechanic: 'danger',
  AwaitingCustomer: 'primary',
  CustomerResponded: 'info',
  ReleasedToMechanic: 'success',
  Cancelled: 'neutral',
};

const ITEM_STATUS_TONES: Readonly<Record<string, StatusBadgeTone>> = {
  Proposed: 'info',
  AwaitingCustomer: 'primary',
  Approved: 'success',
  Rejected: 'danger',
  Released: 'success',
};

export interface ApprovalItemView {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  readonly kindKnown: boolean;
  readonly qty: number;
  readonly unitPriceFormatted: string | null;
  readonly amountFormatted: string | null;
  readonly version: number;
  readonly status: string;
  readonly statusKnown: boolean;
  readonly statusTone: StatusBadgeTone;
  readonly linkedIssueId: string | null;
}

export interface ApprovalAuditView {
  readonly actorRole: string;
  readonly action: string;
  readonly detail: string | null;
  readonly at: string;
  readonly recordsResubmission: boolean;
  readonly recordsWithinTolerance: boolean;
}

export interface ApprovalStatusView {
  readonly proposalId: string;
  readonly jobCardId: string;
  readonly jobNumber: string;
  readonly vehicleLabel: string;
  readonly customerName: string;
  readonly status: string;
  readonly statusKnown: boolean;
  readonly statusLabel: string;
  readonly statusTone: StatusBadgeTone;
  readonly actionsEnabled: false;
  readonly highestItemVersion: number | null;
  readonly submittedAt: string;
  readonly publishedAt: string | null;
  readonly respondedAt: string | null;
  readonly releasedAt: string | null;
  readonly mechanicNote: string | null;
  readonly managerNote: string | null;
  readonly customerNote: string | null;
  readonly totalFormatted: string | null;
  readonly approvedTotalFormatted: string | null;
  readonly pricingValid: boolean;
  readonly items: readonly ApprovalItemView[];
  readonly pendingItems: readonly ApprovalItemView[];
  readonly approvedItems: readonly ApprovalItemView[];
  readonly rejectedItems: readonly ApprovalItemView[];
  readonly releasedItems: readonly ApprovalItemView[];
  readonly unrecognizedItems: readonly ApprovalItemView[];
  readonly audit: readonly ApprovalAuditView[];
  readonly resubmissionAudit: readonly ApprovalAuditView[];
  readonly toleranceAudit: readonly ApprovalAuditView[];
  readonly postReleaseBlocked: boolean;
}

export function formatAuthoritativeMoney(value: number): string | null {
  const parsed = parseMoneyToCents(value);

  return parsed.ok ? formatCents(parsed.cents) : null;
}

function itemTone(status: string): StatusBadgeTone {
  return ITEM_STATUS_TONES[status] ?? 'neutral';
}

function toItemView(item: RepairItemDto): ApprovalItemView {
  const statusKnown = isKnownRepairItemStatus(item.status);

  return {
    id: item.id,
    title: item.title,
    kind: item.kind,
    kindKnown: isKnownRepairItemKind(item.kind),
    qty: item.qty,
    unitPriceFormatted: formatAuthoritativeMoney(item.unitPrice),
    amountFormatted: formatAuthoritativeMoney(item.amount),
    version: item.version,
    status: item.status,
    statusKnown,
    statusTone: statusKnown ? itemTone(item.status) : 'neutral',
    linkedIssueId: item.linkedIssueId,
  };
}

function toAuditView(entry: AuditDto): ApprovalAuditView {
  return {
    actorRole: entry.actorRole,
    action: entry.action,
    detail: entry.detail,
    at: entry.at,
    recordsResubmission: entry.action === APPROVAL_RESUBMISSION_AUDIT_ACTION,
    recordsWithinTolerance: entry.action === APPROVAL_TOLERANCE_AUDIT_ACTION,
  };
}

export function buildApprovalStatusView(
  proposal: ProposalDto,
): ApprovalStatusView {
  const statusKnown = isKnownProposalStatus(proposal.status);
  const items = proposal.items.map(toItemView);
  const audit = proposal.audit.map(toAuditView);
  const versions = items.map(item => item.version);
  const totalFormatted = formatAuthoritativeMoney(proposal.total);
  const approvedTotalFormatted = formatAuthoritativeMoney(
    proposal.approvedTotal,
  );

  return {
    proposalId: proposal.id,
    jobCardId: proposal.jobCardId,
    jobNumber: proposal.jobNumber,
    vehicleLabel: proposal.vehicleLabel,
    customerName: proposal.customerName,
    status: proposal.status,
    statusKnown,
    statusLabel: statusKnown
      ? PROPOSAL_STATUS_LABELS[proposal.status]
      : 'Unrecognized approval status',
    statusTone: statusKnown
      ? PROPOSAL_STATUS_TONES[proposal.status]
      : 'neutral',
    actionsEnabled: false,
    highestItemVersion: versions.length > 0 ? Math.max(...versions) : null,
    submittedAt: proposal.submittedAt,
    publishedAt: proposal.publishedAt,
    respondedAt: proposal.respondedAt,
    releasedAt: proposal.releasedAt,
    mechanicNote: proposal.mechanicNote,
    managerNote: proposal.managerNote,
    customerNote: proposal.customerNote,
    totalFormatted,
    approvedTotalFormatted,
    pricingValid: totalFormatted !== null && approvedTotalFormatted !== null,
    items,
    pendingItems: items.filter(
      item =>
        item.status === 'Proposed' || item.status === 'AwaitingCustomer',
    ),
    approvedItems: items.filter(item => item.status === 'Approved'),
    rejectedItems: items.filter(item => item.status === 'Rejected'),
    releasedItems: items.filter(item => item.status === 'Released'),
    unrecognizedItems: items.filter(item => !item.statusKnown),
    audit,
    resubmissionAudit: audit.filter(entry => entry.recordsResubmission),
    toleranceAudit: audit.filter(entry => entry.recordsWithinTolerance),
    postReleaseBlocked:
      proposal.status === 'ReleasedToMechanic' ||
      items.some(item => item.status === 'Released'),
  };
}
