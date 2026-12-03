import { TestBed } from '@angular/core/testing';

import { buildResubmissionWarning } from '../../utils/resubmission-warning.util';
import { ResubmissionWarning } from './resubmission-warning';

describe('ResubmissionWarning', () => {
  it('renders the indicative difference and states that nothing is submitted automatically', () => {
    const warning = buildResubmissionWarning({
      proposalStatus: 'AwaitingCustomer',
      jobNumber: 'JC-2026-0042',
      itemTitle: 'Front brake pads',
      itemStatus: 'Approved',
      itemVersion: 2,
      currentUnitPrice: '100.00',
      currentQty: 1,
      proposedUnitPrice: '150.00',
      proposedQty: 1,
      jobStatus: 'InProgress',
    });
    const fixture = TestBed.createComponent(ResubmissionWarning);
    fixture.componentRef.setInput('warning', warning);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('100.00');
    expect(element.textContent).toContain('150.00');
    expect(element.textContent).toContain('50.00');
    expect(element.textContent).toContain('Automatic resubmission is off');
    expect(element.textContent).toContain('does not assign a new item version');
    expect(element.querySelector('button')).toBeNull();
  });

  it('does not claim customer reapproval for a blocked released item', () => {
    const warning = buildResubmissionWarning({
      proposalStatus: 'ReleasedToMechanic',
      jobNumber: 'JC-2026-0042',
      itemTitle: 'Front brake pads',
      itemStatus: 'Released',
      itemVersion: 4,
      currentUnitPrice: '100.00',
      currentQty: 1,
      proposedUnitPrice: '180.00',
      proposedQty: 1,
      jobStatus: 'InProgress',
    });
    const fixture = TestBed.createComponent(ResubmissionWarning);
    fixture.componentRef.setInput('warning', warning);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'New customer approval is not claimed',
    );
    expect(fixture.nativeElement.textContent).toContain('B-07');
  });
});
