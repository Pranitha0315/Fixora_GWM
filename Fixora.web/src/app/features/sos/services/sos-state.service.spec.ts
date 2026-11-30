import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../core/auth/session.service';
import { ApiError } from '../../../core/models/api-error.model';
import { BookingActionApiService } from '../../bookings/services/booking-action-api.service';
import type { SosRequest } from '../models/sos.model';
import {
  makeSession,
  MECHANIC_1,
  SOS_A,
  SOS_B,
  sosInStatus,
} from '../testing/sos.fixtures';
import { SosApiService } from './sos-api.service';
import {
  evaluateOutcome,
  SOS_DISPATCH_EXECUTION,
  SosStateService,
} from './sos-state.service';

type Call = { subject: Subject<unknown>; args: unknown[]; unsubscribed: boolean };

function makeApi() {
  const calls: Record<string, Call[]> = {
    getRequests: [],
    acknowledge: [],
    dispatch: [],
    updateStatus: [],
  };
  const make = (name: string) =>
    vi.fn((...args: unknown[]) => {
      const call: Call = { subject: new Subject<unknown>(), args, unsubscribed: false };
      calls[name].push(call);
      return new Observable<unknown>((subscriber) => {
        const inner = call.subject.subscribe(subscriber);
        return () => {
          call.unsubscribed = true;
          inner.unsubscribe();
        };
      });
    });
  return {
    calls,
    api: {
      getRequests: make('getRequests'),
      acknowledge: make('acknowledge'),
      dispatch: make('dispatch'),
      updateStatus: make('updateStatus'),
    },
  };
}

describe('SosStateService', () => {
  let fake: ReturnType<typeof makeApi>;
  let state: SosStateService;
  let session: SessionService;
  const roster = [
    { id: MECHANIC_1, name: 'Mech', phone: '1', employeeCode: 'E1', onDuty: true, activeJobs: 0 },
  ];

  function setup(dispatchEnabled = false) {
    fake = makeApi();
    TestBed.configureTestingModule({
      providers: [
        SosStateService,
        { provide: SosApiService, useValue: fake.api },
        {
          provide: BookingActionApiService,
          useValue: {
            getMechanics: () => of(roster),
          },
        },
        { provide: SOS_DISPATCH_EXECUTION, useValue: dispatchEnabled },
      ],
    });
    session = TestBed.inject(SessionService);
    session.setSession(makeSession());
    state = TestBed.inject(SosStateService);
  }

  const last = (name: string) => fake.calls[name][fake.calls[name].length - 1];
  const settleLoad = (items: SosRequest[]) => {
    state.load();
    last('getRequests').subject.next(items);
    last('getRequests').subject.complete();
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads the open list and exposes loaded state', () => {
    setup();
    state.load();
    expect(state.loading()).toBe(true);
    expect(fake.api.getRequests).toHaveBeenCalledWith(true);
    last('getRequests').subject.next([sosInStatus('Received')]);
    last('getRequests').subject.complete();
    expect(state.loading()).toBe(false);
    expect(state.loaded()).toBe(true);
    expect(state.requests()).toHaveLength(1);
  });

  it('shows an error state on failure and recovers on reload', () => {
    setup();
    state.load();
    last('getRequests').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
    expect(state.loadError()).toBe('failed');
    expect(state.loaded()).toBe(false);
    state.load();
    expect(state.loadError()).toBeNull();
  });

  it('maps HTTP 403 to a restricted state and clears data', () => {
    setup();
    state.load();
    last('getRequests').subject.error(new ApiError(403, 'FORBIDDEN', 'x'));
    expect(state.loadError()).toBe('restricted');
    expect(state.requests()).toEqual([]);
  });

  it('loads the recent view with openOnly=false', () => {
    setup();
    settleLoad([]);
    state.setView('recent');
    expect(fake.api.getRequests).toHaveBeenLastCalledWith(false);
  });

  it('filters loaded requests by search and status', () => {
    setup();
    settleLoad([
      sosInStatus('Received', SOS_A, { customerName: 'Alice', category: 'FlatTyre' }),
      sosInStatus('Resolved', SOS_B, { customerName: 'Bob', category: 'Accident' }),
    ]);
    state.search.set('ali');
    expect(state.filtered().map((r) => r.id)).toEqual([SOS_A]);
    state.search.set('accident');
    expect(state.filtered().map((r) => r.id)).toEqual([SOS_B]);
    state.search.set('');
    state.statusFilter.set('Resolved');
    expect(state.filtered().map((r) => r.id)).toEqual([SOS_B]);
    state.statusFilter.set('Cancelled');
    expect(state.filtered()).toEqual([]);
  });

  it('drops a stale list response after a newer request', () => {
    setup();
    state.load();
    const first = last('getRequests');
    state.load();
    expect(first.unsubscribed).toBe(true);
    first.subject.next([sosInStatus('Received', SOS_A)]);
    expect(state.requests()).toEqual([]);
    last('getRequests').subject.next([sosInStatus('Received', SOS_B)]);
    expect(state.requests().map((r) => r.id)).toEqual([SOS_B]);
  });

  describe('transitions', () => {
    it('acknowledges only Received requests via the dedicated endpoint', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      expect(state.acknowledge(SOS_A, 'n')).toBe('started');
      expect(fake.api.acknowledge).toHaveBeenCalledWith(SOS_A, 'n');
      expect(fake.api.updateStatus).not.toHaveBeenCalled();
    });

    it('rejects acknowledge for non-Received requests', () => {
      setup();
      settleLoad([sosInStatus('Dispatched')]);
      expect(state.acknowledge(SOS_A, null)).toBe('invalid');
      expect(fake.api.acknowledge).not.toHaveBeenCalled();
    });

    it('refuses generic status for Acknowledged and Dispatched targets', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      expect(state.updateStatus(SOS_A, 'Acknowledged', null)).toBe('invalid');
      expect(state.updateStatus(SOS_A, 'Dispatched', null)).toBe('invalid');
      expect(state.updateStatus(SOS_A, 'Resolved', null)).toBe('invalid');
      expect(fake.api.updateStatus).not.toHaveBeenCalled();
    });

    it('allows Cancelled from Received and OnSite from Dispatched', () => {
      setup();
      settleLoad([sosInStatus('Received', SOS_A), sosInStatus('Dispatched', SOS_B)]);
      expect(state.updateStatus(SOS_A, 'Cancelled', null)).toBe('started');
      last('updateStatus').subject.error(new ApiError(409, 'CONFLICT', 'x'));
      expect(state.updateStatus(SOS_B, 'OnSite', null)).toBe('started');
    });

    it('treats terminal requests as read-only', () => {
      setup();
      settleLoad([sosInStatus('Resolved'), sosInStatus('Cancelled', SOS_B)]);
      expect(state.updateStatus(SOS_A, 'Resolved', null)).toBe('invalid');
      expect(state.updateStatus(SOS_B, 'Cancelled', null)).toBe('invalid');
      expect(state.acknowledge(SOS_A, null)).toBe('invalid');
    });
  });

  describe('dispatch restriction', () => {
    it('never sends dispatch while restricted and records the blocker', () => {
      setup(false);
      settleLoad([sosInStatus('Received')]);
      state.loadRoster();
      expect(state.dispatch(SOS_A, MECHANIC_1, null)).toBe('restricted');
      expect(fake.api.dispatch).not.toHaveBeenCalled();
      expect(state.notice()?.tone).toBe('warning');
      expect(state.dispatchRestricted).toBe(true);
    });

    it('sends dispatch only for a mechanic from the loaded directory when enabled', () => {
      setup(true);
      settleLoad([sosInStatus('Received')]);
      state.loadRoster();
      expect(state.roster()).toHaveLength(1);
      expect(state.dispatch(SOS_A, SOS_B, null)).toBe('invalid');
      expect(state.dispatch(SOS_A, MECHANIC_1, 'go')).toBe('started');
      expect(fake.api.dispatch).toHaveBeenCalledWith(SOS_A, MECHANIC_1, 'go');
    });
  });

  describe('mutation safety', () => {
    it('allows a single in-flight mutation and ignores duplicates', () => {
      setup();
      settleLoad([sosInStatus('Received', SOS_A), sosInStatus('Received', SOS_B)]);
      expect(state.acknowledge(SOS_A, null)).toBe('started');
      expect(state.acknowledge(SOS_A, null)).toBe('blocked');
      expect(state.acknowledge(SOS_B, null)).toBe('blocked');
      expect(fake.api.acknowledge).toHaveBeenCalledTimes(1);
    });

    it('does not update optimistically', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      expect(state.requests()[0].status).toBe('Received');
    });

    it('applies the validated server response and then re-reads the list', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      const before = fake.calls['getRequests'].length;
      state.acknowledge(SOS_A, null);
      last('acknowledge').subject.next(sosInStatus('Acknowledged'));
      expect(state.requests()[0].status).toBe('Acknowledged');
      expect(state.mutation()).toBeNull();
      expect(fake.calls['getRequests'].length).toBe(before + 1);
    });

    it('reports definite rejections without entering unknown outcome', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      last('acknowledge').subject.error(new ApiError(409, 'CONFLICT', 'x'));
      expect(state.unknownOutcome()).toBeNull();
      expect(state.notice()?.tone).toBe('error');
      expect(fake.calls['acknowledge']).toHaveLength(1); // no retry
    });

    it('enters unknown outcome on network or server failures and does not retry', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      last('acknowledge').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
      expect(state.unknownOutcome()?.sosId).toBe(SOS_A);
      expect(fake.calls['acknowledge']).toHaveLength(1);
      // further mutations are paused
      expect(state.acknowledge(SOS_A, null)).toBe('blocked');
    });

    it('treats an invalid mutation response as unknown outcome', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      last('acknowledge').subject.error(new Error('Invalid SOS response: identity'));
      expect(state.unknownOutcome()).not.toBeNull();
    });

    it('reconciles an applied outcome from the authoritative list', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      last('acknowledge').subject.error(new ApiError(0, 'NETWORK_ERROR', 'x'));
      last('getRequests').subject.next([sosInStatus('Acknowledged')]);
      expect(state.unknownOutcome()).toBeNull();
      expect(state.notice()?.message).toContain('applied');
    });

    it('reconciles a not-applied outcome and allows retry by the user', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      last('acknowledge').subject.error(new ApiError(502, 'SERVER_ERROR', 'x'));
      last('getRequests').subject.next([sosInStatus('Received')]);
      expect(state.unknownOutcome()).toBeNull();
      expect(state.acknowledge(SOS_A, null)).toBe('started');
    });

    it('keeps the outcome unknown when the record is missing from the list', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      last('acknowledge').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
      last('getRequests').subject.next([sosInStatus('Received', SOS_B)]);
      expect(state.unknownOutcome()).not.toBeNull();
      expect(state.unknownOutcome()?.checking).toBe(false);
    });

    it('keeps the outcome unknown when the reconciliation read fails, then can retry', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      last('acknowledge').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
      last('getRequests').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
      expect(state.unknownOutcome()?.checking).toBe(false);
      state.checkUnknownOutcome();
      expect(state.unknownOutcome()?.checking).toBe(true);
    });

    it('evaluates outcomes from history growth', () => {
      const before = { status: 'Received' as const, historyLength: 1 };
      expect(evaluateOutcome({ target: 'Acknowledged', before }, undefined)).toBe('unknown');
      expect(evaluateOutcome({ target: 'Acknowledged', before }, sosInStatus('Acknowledged'))).toBe('applied');
      expect(evaluateOutcome({ target: 'Acknowledged', before }, sosInStatus('Received'))).toBe('not-applied');
      expect(evaluateOutcome({ target: 'Acknowledged', before }, sosInStatus('Cancelled'))).toBe('changed-elsewhere');
    });
  });

  describe('realtime invalidation', () => {
    it('coalesces repeated invalidations into one refresh', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      const before = fake.calls['getRequests'].length;
      state.invalidate();
      state.invalidate();
      state.invalidate();
      vi.advanceTimersByTime(399);
      expect(fake.calls['getRequests'].length).toBe(before);
      vi.advanceTimersByTime(2);
      expect(fake.calls['getRequests'].length).toBe(before + 1);
    });

    it('queues an invalidation received during an active refresh', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.refresh();
      const during = fake.calls['getRequests'].length;
      state.invalidate();
      vi.advanceTimersByTime(1000);
      expect(fake.calls['getRequests'].length).toBe(during); // still waiting
      last('getRequests').subject.next([sosInStatus('Received')]);
      last('getRequests').subject.complete();
      vi.advanceTimersByTime(500);
      expect(fake.calls['getRequests'].length).toBe(during + 1);
    });

    it('defers refresh while a mutation is in flight', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      const before = fake.calls['getRequests'].length;
      state.invalidate();
      vi.advanceTimersByTime(1000);
      expect(fake.calls['getRequests'].length).toBe(before);
    });

    it('keeps data visible and flags staleness if a background refresh fails', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.refresh();
      last('getRequests').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
      expect(state.stale()).toBe(true);
      expect(state.requests()).toHaveLength(1);
      expect(state.loadError()).toBeNull();
    });

    it('ignores invalidation before the first load or after reset', () => {
      setup();
      state.invalidate();
      vi.advanceTimersByTime(1000);
      expect(fake.api.getRequests).not.toHaveBeenCalled();
    });
  });

  describe('session lifecycle', () => {
    it('clears everything and cancels requests on logout', () => {
      setup();
      TestBed.tick();
      settleLoad([sosInStatus('Received')]);
      state.refresh();
      const pending = last('getRequests');
      session.clearSession();
      TestBed.tick();
      expect(state.requests()).toEqual([]);
      expect(state.loaded()).toBe(false);
      expect(pending.unsubscribed).toBe(true);
    });

    it('clears everything when the session is replaced by another account', () => {
      setup();
      TestBed.tick();
      settleLoad([sosInStatus('Received')]);
      session.setSession(makeSession('mgr-002'));
      TestBed.tick();
      expect(state.requests()).toEqual([]);
    });

    it('clears when access is revoked (role removed)', () => {
      setup();
      TestBed.tick();
      settleLoad([sosInStatus('Received')]);
      session.setSession(makeSession('mgr-001', ['PlatformAdmin']));
      TestBed.tick();
      expect(state.requests()).toEqual([]);
    });

    it('drops late mutation responses after the session ends', () => {
      setup();
      TestBed.tick();
      settleLoad([sosInStatus('Received')]);
      state.acknowledge(SOS_A, null);
      const call = last('acknowledge');
      session.setSession(makeSession('mgr-002'));
      TestBed.tick();
      call.subject.next(sosInStatus('Acknowledged'));
      expect(state.requests()).toEqual([]);
      expect(state.notice()).toBeNull();
    });

    it('cancels pending requests and clears timers on destroy', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.invalidate();
      const calls = fake.calls['getRequests'].length;
      state.ngOnDestroy();
      vi.advanceTimersByTime(2000);
      expect(fake.calls['getRequests'].length).toBe(calls);
      expect(state.requests()).toEqual([]);
    });

    it('cancels an in-flight request on destroy', () => {
      setup();
      settleLoad([sosInStatus('Received')]);
      state.refresh();
      const pending = last('getRequests');
      state.ngOnDestroy();
      expect(pending.unsubscribed).toBe(true);
    });

    it('refuses to load without a valid session', () => {
      setup();
      state.reset();
      state.load();
      expect(fake.api.getRequests).not.toHaveBeenCalled();
    });
  });
});
