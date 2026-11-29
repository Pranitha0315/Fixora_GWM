import type {
  FixProofRevisionImpactResult,
  RevisionImpactTrigger,
} from '../models/fixproof.model';

import {
  evaluateProposalItemRevisionEligibility,
  evaluateRevisionImpact,
  formatCents,
  parseMoneyToCents,
  parseQuantity,
} from './fixproof-pricing.util';

/**
 * Indicative BR-FP-08 resubmission warning.
 *
 * Rules copied from Approvals.cs ReviseItem and
 * ApprovalWorkflowService.RevisionTolerance (0.10m):
 * needsApproval = item was not Approved/Released, quantity changed,
 * or the line-amount increase exceeds 10%.
 *
 * The screen never claims an approval was invalidated or resubmitted.
 * Item.version is not incremented here. There is no separate resubmit
 * endpoint; customer reapproval is a server side effect of PUT revise.
 * Post-release revision stays blocked while B-07 is unresolved.
 */

const TRIGGER_TEXT: Readonly<Record<RevisionImpactTrigger, string>> = {
  'previously-unaccepted':
    'The item is not in Approved or Released status, so a published revision asks the customer to decide again.',
  'quantity-changed':
    'The quantity differs from the current server quantity.',
  'zero-to-positive':
    'The line amount moves from zero to a positive amount.',
  'exceeds-tolerance':
    'The line-amount increase is above the 10% BR-FP-08 tolerance.',
};

export interface ResubmissionWarningInput {
  readonly proposalStatus: string;
  readonly jobNumber: string;
  readonly itemTitle: string;
  readonly itemStatus: string;
  readonly itemVersion: number;
  readonly currentUnitPrice: number | string;
  readonly currentQty: number | string;
  readonly proposedUnitPrice: number | string;
  readonly proposedQty: number | string;
  readonly jobStatus?: string | null;
}

export interface ResubmissionWarningView {
  readonly indicative: true;
  readonly evaluated: boolean;
  readonly errorMessage: string | null;
  readonly previousUnitPrice: string | null;
  readonly proposedUnitPrice: string | null;
  readonly previousQuantity: number | null;
  readonly proposedQuantity: number | null;
  readonly previousLineTotal: string | null;
  readonly revisedLineTotal: string | null;
  readonly difference: string | null;
  readonly needsRenewedApproval: boolean | null;
  readonly changeSummary: readonly string[];
  readonly why: string;
  readonly affectedApproval: string;
  readonly newCustomerApprovalRequired: boolean | null;
  readonly proposalRemainsActionable: boolean;
  readonly actionableExplanation: string;
  readonly nextManagerAction: string;
  readonly postReleaseBlocked: boolean;
  readonly automaticResubmission: false;
  readonly revisionAssignedByScreen: false;
}

function moneyLabel(value: number | string): string | null {
  const parsed = parseMoneyToCents(value);

  return parsed.ok ? formatCents(parsed.cents) : null;
}

function quantityLabel(value: number | string): number | null {
  const parsed = parseQuantity(value);

  return parsed.ok ? parsed.qty : null;
}

function errorMessage(impact: FixProofRevisionImpactResult): string | null {
  if (impact.ok) {
    return null;
  }

  switch (impact.error) {
    case 'unknown-item-status':
      return 'The item status is not a known repair-item status, so resubmission cannot be assessed.';
    case 'invalid-current-price':
      return 'The current unit price could not be read as exact money.';
    case 'invalid-current-qty':
      return 'The current quantity could not be read.';
    case 'invalid-proposed-price':
      return 'The proposed unit price is not valid exact money.';
    case 'invalid-proposed-qty':
      return 'The proposed quantity is not a whole number of at least 1.';
    case 'amount-overflow':
      return 'The line amount exceeds the supported decimal limit.';
    default:
      return 'The indicative resubmission check could not be completed.';
  }
}

export function buildResubmissionWarning(
  input: ResubmissionWarningInput,
): ResubmissionWarningView {
  const impact = evaluateRevisionImpact({
    currentUnitPrice: input.currentUnitPrice,
    currentQty: input.currentQty,
    currentItemStatus: input.itemStatus,
    proposedUnitPrice: input.proposedUnitPrice,
    proposedQty: input.proposedQty,
  });
  const eligibility = evaluateProposalItemRevisionEligibility(
    input.proposalStatus,
    input.itemStatus,
    { jobStatus: input.jobStatus },
  );
  const postReleaseBlocked =
    eligibility.reason === 'released-proposal-revision-restricted' ||
    eligibility.reason === 'released-item-revision-restricted';
  const affectedApproval =
    `Item "${input.itemTitle}" is ${input.itemStatus} at item version ${input.itemVersion} ` +
    `on job ${input.jobNumber} (${input.proposalStatus}).`;

  const base = {
    indicative: true as const,
    previousUnitPrice: moneyLabel(input.currentUnitPrice),
    proposedUnitPrice: moneyLabel(input.proposedUnitPrice),
    previousQuantity: quantityLabel(input.currentQty),
    proposedQuantity: quantityLabel(input.proposedQty),
    affectedApproval,
    postReleaseBlocked,
    automaticResubmission: false as const,
    revisionAssignedByScreen: false as const,
  };

  if (!impact.ok) {
    return {
      ...base,
      evaluated: false,
      errorMessage: errorMessage(impact),
      previousLineTotal: null,
      revisedLineTotal: null,
      difference: null,
      needsRenewedApproval: null,
      changeSummary: [],
      why: 'No resubmission consequence is shown because the indicative check did not complete. The current approval has not been changed.',
      newCustomerApprovalRequired: null,
      proposalRemainsActionable: eligibility.frontendAllowed,
      actionableExplanation: eligibility.frontendAllowed
        ? 'The revision action is eligible, but these values cannot be submitted until they validate.'
        : (eligibility.message ??
          'The revision action is not enabled for this status.'),
      nextManagerAction: postReleaseBlocked
        ? 'Leave the revision blocked. B-07 is unresolved, so this screen will not submit a price change.'
        : 'Correct the values or refresh the proposal. Nothing has been resubmitted.',
    };
  }

  const changeSummary = impact.triggers.map(trigger => TRIGGER_TEXT[trigger]);
  const needs = impact.needsRenewedApproval;

  let why: string;
  let nextManagerAction: string;

  if (postReleaseBlocked) {
    why =
      'A released proposal or released item can require renewed approval under BR-FP-08, but Manager Web keeps that revision blocked while B-07 is unresolved.';
    nextManagerAction =
      'Do not submit this revision. B-07 is unresolved, so no customer resubmission will be sent from this screen.';
  } else if (!eligibility.frontendAllowed) {
    why = eligibility.message ??
      'The server state does not allow a manager revision from this screen.';
    nextManagerAction =
      'No revision will be submitted. Refresh the proposal before taking another action.';
  } else if (needs) {
    why =
      'The indicative BR-FP-08 check says this change would require the customer to approve the item again. The server confirms that only after you submit the revision.';
    nextManagerAction =
      'Use Submit revision and confirm it explicitly. This screen does not resubmit by itself, and the current proposal status stays unchanged until the server responds.';
  } else {
    why =
      'The indicative BR-FP-08 check says this change may stay within the 10% tolerance. The server remains authoritative. This screen has not invalidated the current approval.';
    nextManagerAction =
      'You may submit the revision after confirmation. Do not treat the existing customer decision as cleared unless the returned proposal says so.';
  }

  return {
    ...base,
    evaluated: true,
    errorMessage: null,
    previousLineTotal: impact.oldAmountFormatted,
    revisedLineTotal: impact.newAmountFormatted,
    difference: impact.deltaFormatted,
    needsRenewedApproval: needs,
    changeSummary,
    why,
    newCustomerApprovalRequired: postReleaseBlocked ? null : needs,
    proposalRemainsActionable: eligibility.frontendAllowed,
    actionableExplanation: eligibility.frontendAllowed
      ? 'The manager may submit this revision. The proposal stays actionable only under its current server status until that request succeeds.'
      : (eligibility.message ??
        'The revision action is not enabled for this status.'),
    nextManagerAction,
  };
}
