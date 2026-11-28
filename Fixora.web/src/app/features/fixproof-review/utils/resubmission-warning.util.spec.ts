import { buildResubmissionWarning } from './resubmission-warning.util';

const base = {
  proposalStatus: 'AwaitingCustomer',
  jobNumber: 'JC-2026-0042',
  itemTitle: 'Front brake pads',
  itemStatus: 'Approved',
  itemVersion: 2,
  currentUnitPrice: '100.00',
  currentQty: 1,
  proposedUnitPrice: '100.00',
  proposedQty: 1,
  jobStatus: 'InProgress',
};

describe('resubmission warning', () => {
  it('does not require renewed approval for an accepted item inside the 10% tolerance', () => {
    const warning = buildResubmissionWarning({
      ...base,
      proposedUnitPrice: '110.00',
    });

    expect(warning.evaluated).toBe(true);
    expect(warning.needsRenewedApproval).toBe(false);
    expect(warning.newCustomerApprovalRequired).toBe(false);
    expect(warning.previousLineTotal).toBe('100.00');
    expect(warning.revisedLineTotal).toBe('110.00');
    expect(warning.difference).toBe('10.00');
    expect(warning.automaticResubmission).toBe(false);
    expect(warning.revisionAssignedByScreen).toBe(false);
    expect(warning.proposalRemainsActionable).toBe(true);
    expect(warning.why).toContain('has not invalidated');
  });

  it('requires renewed approval when the increase exceeds 10%', () => {
    const warning = buildResubmissionWarning({
      ...base,
      proposedUnitPrice: '110.01',
    });

    expect(warning.needsRenewedApproval).toBe(true);
    expect(warning.newCustomerApprovalRequired).toBe(true);
    expect(warning.changeSummary.join(' ')).toContain('10%');
    expect(warning.nextManagerAction).toContain('does not resubmit');
    expect(warning.affectedApproval).toContain('item version 2');
    expect(warning.affectedApproval).toContain('JC-2026-0042');
  });

  it('requires renewed approval when quantity changes inside the price tolerance', () => {
    const warning = buildResubmissionWarning({
      ...base,
      proposedQty: 2,
    });

    expect(warning.needsRenewedApproval).toBe(true);
    expect(warning.previousQuantity).toBe(1);
    expect(warning.proposedQuantity).toBe(2);
    expect(warning.revisedLineTotal).toBe('200.00');
    expect(warning.difference).toBe('100.00');
  });

  it('keeps post-release revision blocked and does not claim a new customer approval was sent', () => {
    const warning = buildResubmissionWarning({
      ...base,
      proposalStatus: 'ReleasedToMechanic',
      itemStatus: 'Released',
      proposedUnitPrice: '250.00',
      jobStatus: 'InProgress',
    });

    expect(warning.postReleaseBlocked).toBe(true);
    expect(warning.proposalRemainsActionable).toBe(false);
    expect(warning.newCustomerApprovalRequired).toBeNull();
    expect(warning.nextManagerAction).toContain('B-07');
    expect(warning.automaticResubmission).toBe(false);
  });

  it('does not assess resubmission for an unknown item status', () => {
    const warning = buildResubmissionWarning({
      ...base,
      itemStatus: 'Blessed',
    });

    expect(warning.evaluated).toBe(false);
    expect(warning.needsRenewedApproval).toBeNull();
    expect(warning.newCustomerApprovalRequired).toBeNull();
    expect(warning.why).toContain('has not been changed');
    expect(warning.errorMessage).toContain('not a known');
  });

  it('blocks the action when job status is terminal', () => {
    const warning = buildResubmissionWarning({
      ...base,
      proposedUnitPrice: '200.00',
      jobStatus: 'Completed',
    });

    expect(warning.needsRenewedApproval).toBe(true);
    expect(warning.proposalRemainsActionable).toBe(false);
    expect(warning.actionableExplanation).toContain('Completed or Closed');
    expect(warning.nextManagerAction).toContain('No revision will be submitted');
  });

  it('rejects excessive decimal precision without a fabricated difference', () => {
    const warning = buildResubmissionWarning({
      ...base,
      proposedUnitPrice: '100.001',
    });

    expect(warning.evaluated).toBe(false);
    expect(warning.difference).toBeNull();
    expect(warning.revisedLineTotal).toBeNull();
  });
});
