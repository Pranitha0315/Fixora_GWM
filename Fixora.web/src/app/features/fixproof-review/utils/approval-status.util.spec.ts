import type { ProposalDto } from '../models/fixproof.model';
import {
  APPROVAL_RESUBMISSION_AUDIT_ACTION,
  APPROVAL_TOLERANCE_AUDIT_ACTION,
  buildApprovalStatusView,
  formatAuthoritativeMoney,
} from './approval-status.util';

const PROPOSAL_ID = '88888888-8888-4888-8888-888888888888';
const JOB_ID = '11111111-1111-4111-8111-111111111111';
const ITEM_ID = '99999999-9999-4999-8999-999999999999';

function proposal(overrides: Partial<ProposalDto> = {}): ProposalDto {
  return {
    id: PROPOSAL_ID,
    jobCardId: JOB_ID,
    jobNumber: 'JC-2026-0042',
    vehicleLabel: 'Suzuki Wagon R (NP CAB-4521)',
    customerName: 'Kavitha',
    status: 'AwaitingCustomer',
    mechanicId: '55555555-5555-4555-8555-555555555555',
    mechanicName: 'Ravi',
    mechanicNote: 'Pads',
    managerNote: 'Reviewed',
    customerNote: 'Call me',
    submittedAt: '2026-11-27T08:40:00Z',
    publishedAt: '2026-11-27T09:00:00Z',
    respondedAt: null,
    releasedAt: null,
    total: 4200,
    approvedTotal: 0,
    items: [
      {
        id: ITEM_ID,
        title: 'Front brake pads',
        kind: 'Part',
        qty: 2,
        unitPrice: 2100,
        amount: 4200,
        version: 3,
        status: 'AwaitingCustomer',
        linkedIssueId: null,
      },
    ],
    audit: [],
    ...overrides,
  };
}

describe('approval status view', () => {
  it('maps known proposal fields, item version and exact money', () => {
    const view = buildApprovalStatusView(proposal());

    expect(view.statusKnown).toBe(true);
    expect(view.statusLabel).toBe('Awaiting customer');
    expect(view.actionsEnabled).toBe(false);
    expect(view.highestItemVersion).toBe(3);
    expect(view.totalFormatted).toBe('4200.00');
    expect(view.approvedTotalFormatted).toBe('0.00');
    expect(view.pendingItems).toHaveLength(1);
    expect(view.approvedItems).toHaveLength(0);
    expect(view.customerName).toBe('Kavitha');
    expect(view.jobNumber).toBe('JC-2026-0042');
  });

  it('does not treat an unknown status as approved or actionable', () => {
    const view = buildApprovalStatusView(
      proposal({
        status: 'ApprovedByManager',
        items: [
          {
            id: ITEM_ID,
            title: 'Mystery item',
            kind: 'Other',
            qty: 1,
            unitPrice: 10,
            amount: 10,
            version: 1,
            status: 'Blessed',
            linkedIssueId: null,
          },
        ],
      }),
    );

    expect(view.statusKnown).toBe(false);
    expect(view.statusLabel).toBe('Unrecognized approval status');
    expect(view.actionsEnabled).toBe(false);
    expect(view.approvedItems).toHaveLength(0);
    expect(view.unrecognizedItems).toHaveLength(1);
    expect(view.unrecognizedItems[0].statusKnown).toBe(false);
  });

  it('records only the exact server audit literals for resubmission and tolerance', () => {
    const view = buildApprovalStatusView(
      proposal({
        audit: [
          {
            actorRole: 'Manager',
            action: APPROVAL_RESUBMISSION_AUDIT_ACTION,
            detail: 'Pads: 1 × Rs 2,500',
            at: '2026-11-27T10:00:00Z',
          },
          {
            actorRole: 'Manager',
            action: APPROVAL_TOLERANCE_AUDIT_ACTION,
            detail: null,
            at: '2026-11-27T11:00:00Z',
          },
          {
            actorRole: 'Manager',
            action: 'Revised needs approval again',
            detail: 'lookalike',
            at: '2026-11-27T12:00:00Z',
          },
        ],
      }),
    );

    expect(view.resubmissionAudit).toHaveLength(1);
    expect(view.toleranceAudit).toHaveLength(1);
    expect(view.audit[2].recordsResubmission).toBe(false);
  });

  it('flags released proposals and hides money that is not exact', () => {
    const view = buildApprovalStatusView(
      proposal({
        status: 'ReleasedToMechanic',
        total: Number.NaN,
        approvedTotal: 10.123,
      }),
    );

    expect(view.postReleaseBlocked).toBe(true);
    expect(view.pricingValid).toBe(false);
    expect(view.totalFormatted).toBeNull();
    expect(formatAuthoritativeMoney(10.12)).toBe('10.12');
    expect(formatAuthoritativeMoney(10.123)).toBeNull();
  });

  it('groups approved and rejected items without inventing a proposal revision', () => {
    const view = buildApprovalStatusView(
      proposal({
        status: 'CustomerResponded',
        approvedTotal: 100,
        items: [
          {
            id: ITEM_ID,
            title: 'Approved part',
            kind: 'Part',
            qty: 1,
            unitPrice: 100,
            amount: 100,
            version: 4,
            status: 'Approved',
            linkedIssueId: null,
          },
          {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            title: 'Rejected labour',
            kind: 'Labour',
            qty: 1,
            unitPrice: 50,
            amount: 50,
            version: 2,
            status: 'Rejected',
            linkedIssueId: null,
          },
        ],
      }),
    );

    expect(view.highestItemVersion).toBe(4);
    expect(view.approvedItems.map(item => item.title)).toEqual([
      'Approved part',
    ]);
    expect(view.rejectedItems).toHaveLength(1);
    expect(view.approvedTotalFormatted).toBe('100.00');
  });
});
