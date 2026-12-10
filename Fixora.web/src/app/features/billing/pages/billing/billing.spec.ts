import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../../core/auth/session.service';
import { ApiError } from '../../../../core/models/api-error.model';
import { BillingApiService } from '../../services/billing-api.service';
import { BillingStateService, PAYMENT_EXECUTION } from '../../services/billing-state.service';
import { INV_A, INV_B, invoice, makeSession, paidInvoice } from '../../testing/billing.fixtures';
import { Billing } from './billing';

describe('Billing page', () => {
  let fixture: ComponentFixture<Billing>;
  let list$: Observable<unknown>;
  let api: { getInvoices: ReturnType<typeof vi.fn>; recordPayment: ReturnType<typeof vi.fn> };

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const click = (selector: string, label?: string) => {
    const found = Array.from(el().querySelectorAll<HTMLElement>(selector)).find(
      (c) => !label || (c.textContent ?? '').includes(label),
    );
    expect(found, `${selector} ${label ?? ''}`).toBeTruthy();
    found!.click();
    fixture.detectChanges();
  };

  async function create(enabled = false) {
    api = {
      getInvoices: vi.fn(() => list$),
      recordPayment: vi.fn(() => of(paidInvoice())),
    };
    TestBed.configureTestingModule({
      imports: [Billing],
      providers: [
        BillingStateService,
        { provide: BillingApiService, useValue: api },
        { provide: PAYMENT_EXECUTION, useValue: enabled },
      ],
    });
    TestBed.inject(SessionService).setSession(makeSession());
    fixture = TestBed.createComponent(Billing);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    list$ = of([invoice(), paidInvoice(INV_B, 'BankTransfer', 'INV-0002')]);
  });
  afterEach(() => TestBed.resetTestingModule());

  it('V2: renders an invoice table, highlights the selected row and closes the details panel', async () => {
    await create();
    expect(el().querySelector('table.ws-table thead')?.textContent).toContain('Invoice number');
    expect(el().querySelector('.invoice-detail')).toBeNull();
    click('.invoice-item', 'INV-0001');
    expect(el().querySelector('tr.is-selected')?.textContent).toContain('INV-0001');
    expect(el().querySelector('.invoice-detail')?.textContent).toContain('Payment information');
    click('button[aria-label="Close invoice details"]');
    expect(el().querySelector('.invoice-detail')).toBeNull();
  });

  it('V2: labels totals as loaded-record totals and pages loaded invoices', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      invoice({ id: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb${String(10 + i)}`, number: `INV-${i + 100}` }),
    );
    list$ = of(many);
    await create();
    expect(text()).toContain('(loaded)');
    expect(el().querySelectorAll('table.ws-table tbody tr').length).toBe(10);
    expect(el().querySelector('.pager')?.textContent).toContain('of 12 loaded invoices');
    click('.pager button[aria-label="Next page"]');
    expect(el().querySelectorAll('table.ws-table tbody tr').length).toBe(2);
  });

  it('shows loading, then invoices with summary', async () => {
    list$ = new Subject<never>();
    await create();
    expect(el().querySelector('fx-loading-state')).toBeTruthy();
    TestBed.resetTestingModule();
    list$ = of([invoice(), paidInvoice(INV_B, 'Cash', 'INV-0002')]);
    await create();
    expect(text()).toContain('INV-0001');
    expect(el().querySelector('[data-testid="summary"]')?.textContent).toContain('Rs 1,090.50');
    expect(api.getInvoices).toHaveBeenCalledWith(undefined);
  });

  it('shows empty and error states', async () => {
    list$ = of([]);
    await create();
    expect(text()).toContain('No invoices');
    TestBed.resetTestingModule();
    list$ = throwError(() => new ApiError(500, 'SERVER_ERROR', 'x'));
    await create();
    expect(el().querySelector('fx-error-state')).toBeTruthy();
  });

  it('shows restricted state for 403', async () => {
    list$ = throwError(() => new ApiError(403, 'FORBIDDEN', 'x'));
    await create();
    expect(text()).toContain('Access restricted');
  });

  it('labels the 200-record cap', async () => {
    list$ = of(
      Array.from({ length: 200 }, (_, i) =>
        invoice({ id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`, number: `N${i}` }),
      ),
    );
    await create();
    expect(el().querySelector('[data-testid="truncated"]')?.textContent).toContain('at most 200');
  });

  it('applies the outstanding filter through the API', async () => {
    await create();
    click('.view-tab', 'Outstanding');
    expect(api.getInvoices).toHaveBeenLastCalledWith('Unpaid');
  });

  it('shows invoice details, lines and does not claim a payment on unpaid invoices', async () => {
    await create();
    click('.invoice-item', 'INV-0001');
    expect(text()).toContain('No payment recorded');
    expect(text()).toContain('Service');
    expect(text()).toContain('Outstanding balance');
    click('.invoice-item', 'INV-0002');
    expect(text()).toContain('Bank transfer');
    expect(el().querySelector('[data-testid="settled"]')).toBeTruthy();
  });

  it('renders text safely', async () => {
    list$ = of([invoice({ lines: [{ description: '<img src=x onerror=alert(1)>', qty: 1, unitPrice: 1, amount: 1 }] })]);
    await create();
    click('.invoice-item', 'INV-0001');
    expect(el().querySelector('img')).toBeNull();
  });

  it('keeps payment submission disabled and states the backend dependency', async () => {
    await create(false);
    click('.invoice-item', 'INV-0001');
    expect(el().querySelector('[data-testid="payment-restricted"]')?.textContent).toContain('no concurrency protection');
    click('fx-button button', 'Record cash / bank payment');
    const submit = Array.from(el().querySelectorAll<HTMLButtonElement>('[modal-footer] button')).find((b) => b.textContent?.includes('Record payment'))!;
    expect(submit.disabled).toBe(true);
    submit.click();
    expect(api.recordPayment).not.toHaveBeenCalled();
  });

  it('requires a method before submission and sends one request when enabled', async () => {
    await create(true);
    click('.invoice-item', 'INV-0001');
    click('fx-button button', 'Record cash / bank payment');
    const submit = () => Array.from(el().querySelectorAll<HTMLButtonElement>('[modal-footer] button')).find((b) => b.textContent?.includes('Record payment'))!;
    expect(submit().disabled).toBe(true);
    const select = el().querySelector<HTMLSelectElement>('select')!;
    select.value = 'Cash';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(submit().disabled).toBe(false);
    submit().click();
    fixture.detectChanges();
    expect(api.recordPayment).toHaveBeenCalledTimes(1);
    expect(api.recordPayment).toHaveBeenCalledWith(INV_A, 'Cash', null);
  });

  it('pauses payments on unknown outcome', async () => {
    await create(true);
    click('.invoice-item', 'INV-0001');
    api.recordPayment.mockReturnValue(throwError(() => new ApiError(500, 'SERVER_ERROR', 'x')));
    api.getInvoices.mockReturnValue(new Subject());
    TestBed.inject(BillingStateService).recordPayment(INV_A, 'Cash', null);
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="unknown-payment"]')).toBeTruthy();
    const open = Array.from(el().querySelectorAll<HTMLButtonElement>('fx-button button')).find((b) => b.textContent?.includes('Record cash'));
    expect(open?.disabled).toBe(true);
  });

  it('clears displayed data on logout', async () => {
    await create();
    expect(text()).toContain('INV-0001');
    TestBed.inject(SessionService).clearSession();
    TestBed.tick();
    fixture.detectChanges();
    expect(text()).not.toContain('INV-0001');
  });
});
