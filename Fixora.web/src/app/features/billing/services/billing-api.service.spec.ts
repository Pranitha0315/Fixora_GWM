import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_CONFIG } from '../../../core/config/api.config';
import { INV_A, INV_B, rawInvoice } from '../testing/billing.fixtures';
import { BillingApiService } from './billing-api.service';

const BASE = 'https://api.fixora.test/api/v1/manager/billing';

describe('BillingApiService', () => {
  let service: BillingApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
      ],
    });
    service = TestBed.inject(BillingApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lists all invoices without query parameters', () => {
    const result = service.getInvoices();
    http.expectNone(`${BASE}/invoices`);
    result.subscribe();
    const req = http.expectOne(`${BASE}/invoices`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual([]);
    req.flush([]);
  });

  it('filters by status via the status query parameter', () => {
    service.getInvoices('Unpaid').subscribe();
    const req = http.expectOne(`${BASE}/invoices?status=Unpaid`);
    expect(req.request.method).toBe('GET');
    req.flush([rawInvoice()]);
  });

  it('rejects a filtered response containing another status', () => {
    const error = vi.fn();
    service.getInvoices('Unpaid').subscribe({ error });
    http.expectOne(`${BASE}/invoices?status=Unpaid`).flush([rawInvoice({ status: 'Paid', paymentMethod: 'Cash', paidAt: '2026-11-28T11:00:00' })]);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed lists and never retries', () => {
    const error = vi.fn();
    service.getInvoices().subscribe({ error });
    http.expectOne(`${BASE}/invoices`).flush({ nope: true });
    expect(error).toHaveBeenCalledTimes(1);
    http.expectNone(`${BASE}/invoices`);
  });

  it('posts cash payment with { method, reference } only', () => {
    const next = vi.fn();
    service.recordPayment(INV_A, 'Cash', '  ref-1 ').subscribe(next);
    const req = http.expectOne(`${BASE}/invoices/${INV_A}/payments`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ method: 'Cash', reference: 'ref-1' });
    req.flush(rawInvoice({ status: 'Paid', paymentMethod: 'Cash', paidAt: '2026-11-28T11:00:00' }));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('posts bank transfer with a null blank reference', () => {
    service.recordPayment(INV_A, 'BankTransfer', '  ').subscribe();
    const req = http.expectOne(`${BASE}/invoices/${INV_A}/payments`);
    expect(req.request.body).toEqual({ method: 'BankTransfer', reference: null });
    req.flush(rawInvoice({ status: 'Paid', paymentMethod: 'BankTransfer', paidAt: '2026-11-28T11:00:00' }));
  });

  it('rejects an unsupported method before any request', () => {
    const error = vi.fn();
    service.recordPayment(INV_A, 'Card' as never).subscribe({ error });
    http.expectNone(`${BASE}/invoices/${INV_A}/payments`);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['other invoice', { id: INV_B, number: 'X2', status: 'Paid', paymentMethod: 'Cash', paidAt: '2026-11-28T11:00:00' }],
    ['still unpaid', {}],
    ['different method', { status: 'Paid', paymentMethod: 'BankTransfer', paidAt: '2026-11-28T11:00:00' }],
    ['paid without paidAt', { status: 'Paid', paymentMethod: 'Cash' }],
  ])('rejects an unconfirmed payment response: %s', (_n, override) => {
    const error = vi.fn();
    service.recordPayment(INV_A, 'Cash').subscribe({ error });
    http.expectOne(`${BASE}/invoices/${INV_A}/payments`).flush(rawInvoice(override));
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('does not retry a failed payment', () => {
    const error = vi.fn();
    service.recordPayment(INV_A, 'Cash').subscribe({ error });
    http.expectOne(`${BASE}/invoices/${INV_A}/payments`).flush('x', { status: 500, statusText: 'err' });
    expect(error).toHaveBeenCalledTimes(1);
    http.expectNone(`${BASE}/invoices/${INV_A}/payments`);
  });
});
