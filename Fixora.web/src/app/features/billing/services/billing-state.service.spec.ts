import { TestBed } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../core/auth/session.service';
import { ApiError } from '../../../core/models/api-error.model';
import {
  INV_A,
  INV_B,
  invoice,
  makeSession,
  paidInvoice,
} from '../testing/billing.fixtures';
import { BillingApiService } from './billing-api.service';
import { BillingStateService, PAYMENT_EXECUTION } from './billing-state.service';

type Call = { subject: Subject<unknown>; args: unknown[]; unsubscribed: boolean };

function makeApi() {
  const calls: Record<string, Call[]> = { getInvoices: [], recordPayment: [] };
  const make = (name: string) =>
    vi.fn((...args: unknown[]) => {
      const call: Call = { subject: new Subject<unknown>(), args, unsubscribed: false };
      calls[name].push(call);
      return new Observable<unknown>((s) => {
        const inner = call.subject.subscribe(s);
        return () => {
          call.unsubscribed = true;
          inner.unsubscribe();
        };
      });
    });
  return { calls, api: { getInvoices: make('getInvoices'), recordPayment: make('recordPayment') } };
}

describe('BillingStateService', () => {
  let fake: ReturnType<typeof makeApi>;
  let state: BillingStateService;
  let session: SessionService;
  const last = (n: string) => fake.calls[n][fake.calls[n].length - 1];

  function setup(enabled = false) {
    fake = makeApi();
    TestBed.configureTestingModule({
      providers: [
        BillingStateService,
        { provide: BillingApiService, useValue: fake.api },
        { provide: PAYMENT_EXECUTION, useValue: enabled },
      ],
    });
    session = TestBed.inject(SessionService);
    session.setSession(makeSession());
    state = TestBed.inject(BillingStateService);
    TestBed.tick();
  }
  const settle = (items = [invoice(), invoice({ id: INV_B, number: 'INV-0002' })]) => {
    state.load();
    last('getInvoices').subject.next(items);
    last('getInvoices').subject.complete();
  };

  beforeEach(() => TestBed.resetTestingModule());

  it('loads invoices and computes outstanding totals in minor units', () => {
    setup();
    settle([invoice({ total: 0.1 }), invoice({ id: INV_B, number: 'B', total: 0.2 }), paidInvoice('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Cash', 'C')]);
    expect(state.loaded()).toBe(true);
    expect(state.outstanding()).toHaveLength(2);
    expect(state.outstandingTotal()).toBe(0.3);
    expect(state.possiblyTruncated()).toBe(false);
  });

  it('flags possible truncation at the 200 record cap', () => {
    setup();
    const many = Array.from({ length: 200 }, (_, i) =>
      invoice({ id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`, number: `N${i}` }),
    );
    settle(many);
    expect(state.possiblyTruncated()).toBe(true);
  });

  it('distinguishes an empty result from an error', () => {
    setup();
    settle([]);
    expect(state.loaded()).toBe(true);
    expect(state.invoices()).toEqual([]);
    state.load();
    last('getInvoices').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
    expect(state.loadError()).toBe('failed');
  });

  it('maps 403 to restricted and clears data', () => {
    setup();
    settle();
    state.load();
    last('getInvoices').subject.error(new ApiError(403, 'FORBIDDEN', 'x'));
    expect(state.loadError()).toBe('restricted');
    expect(state.invoices()).toEqual([]);
  });

  it('passes the status filter to the API', () => {
    setup();
    settle();
    state.setFilter('Unpaid');
    expect(fake.api.getInvoices).toHaveBeenLastCalledWith('Unpaid');
    state.setFilter('all');
    expect(fake.api.getInvoices).toHaveBeenLastCalledWith(undefined);
  });

  it('ignores a stale list response after a newer request', () => {
    setup();
    state.load();
    const first = last('getInvoices');
    state.load();
    expect(first.unsubscribed).toBe(true);
    first.subject.next([invoice()]);
    expect(state.invoices()).toEqual([]);
  });

  describe('payment restriction', () => {
    it('never sends a payment while restricted', () => {
      setup(false);
      settle();
      expect(state.recordPayment(INV_A, 'Cash', null)).toBe('restricted');
      expect(fake.api.recordPayment).not.toHaveBeenCalled();
      expect(state.notice()?.tone).toBe('warning');
      expect(state.paymentRestricted).toBe(true);
    });
  });

  describe('payment submission (when enabled)', () => {
    it('sends exactly one request and blocks concurrent submissions', () => {
      setup(true);
      settle();
      expect(state.recordPayment(INV_A, 'Cash', 'r')).toBe('started');
      expect(state.recordPayment(INV_A, 'Cash', 'r')).toBe('blocked');
      expect(state.recordPayment(INV_B, 'BankTransfer', null)).toBe('blocked');
      expect(fake.calls['recordPayment']).toHaveLength(1);
      expect(fake.api.recordPayment).toHaveBeenCalledWith(INV_A, 'Cash', 'r');
    });

    it('does not change the balance optimistically', () => {
      setup(true);
      settle();
      state.recordPayment(INV_A, 'Cash', null);
      expect(state.invoices()[0].status).toBe('Unpaid');
      expect(state.outstanding()).toHaveLength(2);
    });

    it('rejects paid or unknown invoices', () => {
      setup(true);
      settle([paidInvoice()]);
      expect(state.recordPayment(INV_A, 'Cash', null)).toBe('invalid');
      expect(state.recordPayment(INV_B, 'Cash', null)).toBe('invalid');
    });

    it('applies the confirmed response and re-reads the list', () => {
      setup(true);
      settle();
      const before = fake.calls['getInvoices'].length;
      state.recordPayment(INV_A, 'Cash', null);
      last('recordPayment').subject.next(paidInvoice());
      expect(state.invoices()[0].status).toBe('Paid');
      expect(state.paying()).toBeNull();
      expect(fake.calls['getInvoices'].length).toBe(before + 1);
    });

    it('reports definite rejections without unknown state or retry', () => {
      setup(true);
      settle();
      state.recordPayment(INV_A, 'Cash', null);
      last('recordPayment').subject.error(new ApiError(409, 'CONFLICT', 'x'));
      expect(state.unknownPayment()).toBeNull();
      expect(state.notice()?.tone).toBe('error');
      expect(fake.calls['recordPayment']).toHaveLength(1);
    });

    it('treats network and server failures as unknown outcomes and blocks resubmission', () => {
      setup(true);
      settle();
      state.recordPayment(INV_A, 'Cash', null);
      last('recordPayment').subject.error(new ApiError(0, 'NETWORK_ERROR', 'x'));
      expect(state.unknownPayment()?.invoiceId).toBe(INV_A);
      expect(state.recordPayment(INV_A, 'Cash', null)).toBe('blocked');
      expect(fake.calls['recordPayment']).toHaveLength(1);
    });

    it('treats an invalid response after submit as unknown', () => {
      setup(true);
      settle();
      state.recordPayment(INV_A, 'Cash', null);
      last('recordPayment').subject.error(new Error('Invalid invoice response: payment confirmation'));
      expect(state.unknownPayment()).not.toBeNull();
    });

    it('reconciles to paid from the authoritative list', () => {
      setup(true);
      settle();
      state.recordPayment(INV_A, 'Cash', null);
      last('recordPayment').subject.error(new ApiError(504, 'SERVER_ERROR', 'x'));
      last('getInvoices').subject.next([paidInvoice()]);
      expect(state.unknownPayment()).toBeNull();
      expect(state.notice()?.message).toContain('paid');
    });

    it('reconciles to not-applied when still unpaid, allowing a deliberate retry', () => {
      setup(true);
      settle();
      state.recordPayment(INV_A, 'Cash', null);
      last('recordPayment').subject.error(new ApiError(502, 'SERVER_ERROR', 'x'));
      last('getInvoices').subject.next([invoice()]);
      expect(state.unknownPayment()).toBeNull();
      expect(state.notice()?.message).toContain('not applied');
      state.load();
      last('getInvoices').subject.next([invoice()]);
      expect(state.recordPayment(INV_A, 'Cash', null)).toBe('started');
    });

    it('stays unknown if the invoice is missing or the read fails', () => {
      setup(true);
      settle();
      state.recordPayment(INV_A, 'Cash', null);
      last('recordPayment').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
      last('getInvoices').subject.next([invoice({ id: INV_B, number: 'B' })]);
      expect(state.unknownPayment()?.checking).toBe(false);
      state.checkUnknownPayment();
      last('getInvoices').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
      expect(state.unknownPayment()).not.toBeNull();
    });
  });

  describe('session isolation', () => {
    it('clears data and cancels requests on logout', () => {
      setup();
      settle();
      state.load();
      const pending = last('getInvoices');
      session.clearSession();
      TestBed.tick();
      expect(state.invoices()).toEqual([]);
      expect(pending.unsubscribed).toBe(true);
    });

    it('clears data on account switch and drops late responses', () => {
      setup();
      state.load();
      const pending = last('getInvoices');
      session.setSession(makeSession('mgr-002'));
      TestBed.tick();
      pending.subject.next([invoice()]);
      expect(state.invoices()).toEqual([]);
      expect(state.loaded()).toBe(false);
    });

    it('clears on role revocation', () => {
      setup();
      settle();
      session.setSession(makeSession('mgr-001', ['PlatformAdmin']));
      TestBed.tick();
      expect(state.invoices()).toEqual([]);
    });

    it('drops late payment responses after the session ends', () => {
      setup(true);
      settle();
      state.recordPayment(INV_A, 'Cash', null);
      const call = last('recordPayment');
      session.setSession(makeSession('mgr-002'));
      TestBed.tick();
      call.subject.next(paidInvoice());
      expect(state.invoices()).toEqual([]);
      expect(state.notice()).toBeNull();
    });

    it('does not load without a valid session', () => {
      setup();
      state.reset();
      state.load();
      expect(fake.api.getInvoices).not.toHaveBeenCalled();
    });
  });
});
