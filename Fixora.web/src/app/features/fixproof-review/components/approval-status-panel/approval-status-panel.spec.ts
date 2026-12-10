import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import type { ProposalDto } from '../../models/fixproof.model';
import { ApprovalStatusPanel } from './approval-status-panel';

const PROPOSAL_ID = '88888888-8888-4888-8888-888888888888';
const JOB_ID = '11111111-1111-4111-8111-111111111111';
const VEHICLE_ID = '44444444-4444-4444-8444-444444444444';

function proposal(status = 'AwaitingCustomer'): ProposalDto {
  return {
    id: PROPOSAL_ID,
    jobCardId: JOB_ID,
    jobNumber: 'JC-2026-0042',
    vehicleLabel: 'Suzuki Wagon R (NP CAB-4521)',
    customerName: 'Kavitha',
    status,
    mechanicId: '55555555-5555-4555-8555-555555555555',
    mechanicName: 'Ravi',
    mechanicNote: null,
    managerNote: null,
    customerNote: null,
    submittedAt: '2026-11-27T08:40:00Z',
    publishedAt: null,
    respondedAt: null,
    releasedAt: null,
    total: 4200,
    approvedTotal: 0,
    items: [
      {
        id: '99999999-9999-4999-8999-999999999999',
        title: 'Front brake pads',
        kind: 'Part',
        qty: 1,
        unitPrice: 4200,
        amount: 4200,
        version: 1,
        status: 'AwaitingCustomer',
        linkedIssueId: null,
      },
    ],
    audit: [
      {
        actorRole: 'Manager',
        action: 'Revised · needs approval again',
        detail: 'Pads',
        at: '2026-11-27T10:00:00Z',
      },
    ],
  };
}

describe('ApprovalStatusPanel', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
  });

  it('renders status, money, history and a vehicle link without action buttons', () => {
    const fixture = TestBed.createComponent(ApprovalStatusPanel);
    fixture.componentRef.setInput('proposal', proposal());
    fixture.componentRef.setInput('vehicleId', VEHICLE_ID);
    fixture.componentRef.setInput('jobStatus', 'AwaitingCustomerApproval');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('Awaiting customer');
    expect(element.textContent).toContain('4200.00');
    expect(element.textContent).toContain('JC-2026-0042');
    expect(element.textContent).toContain('Kavitha');
    expect(element.textContent).toContain('Revised · needs approval again');
    expect(
      element.querySelector('[data-testid="approval-vehicle-link"]')?.getAttribute(
        'href',
      ),
    ).toBe(`/vehicles/${VEHICLE_ID}`);
    expect(element.querySelector('button')).toBeNull();
    expect(element.querySelector('[data-testid="approval-resubmission-audit"]')).toBeTruthy();
  });

  it('shows an unknown status warning and no vehicle link when the id is absent', () => {
    const fixture = TestBed.createComponent(ApprovalStatusPanel);
    fixture.componentRef.setInput('proposal', proposal('NotAStatus'));
    fixture.componentRef.setInput('vehicleId', null);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[data-testid="approval-unknown-status"]')).toBeTruthy();
    expect(element.textContent).toContain('not treated as approved');
    expect(element.querySelector('[data-testid="approval-vehicle-link"]')).toBeNull();
    expect(
      element.querySelector('[data-testid="approval-vehicle-unavailable"]'),
    ).toBeTruthy();
  });
});
