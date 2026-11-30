import { signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../../core/auth/session.service';
import { ApiError } from '../../../../core/models/api-error.model';
import { BookingActionApiService } from '../../../bookings/services/booking-action-api.service';
import { SosApiService } from '../../services/sos-api.service';
import { SosRealtimeService } from '../../services/sos-realtime.service';
import { SOS_DISPATCH_EXECUTION, SosStateService } from '../../services/sos-state.service';
import {
  makeSession,
  MECHANIC_1,
  SOS_A,
  SOS_B,
  sosInStatus,
} from '../../testing/sos.fixtures';
import { Sos } from './sos';

class FakeRealtime {
  readonly invalidated = new Subject<{ sosId: string; receivedAtMs: number }>();
  readonly connected = new Subject<{ reason: 'initial' | 'reconnected'; atMs: number }>();
  invalidated$ = this.invalidated.asObservable();
  connected$ = this.connected.asObservable();
  readonly connectionView = signal({
    state: 'connected',
    label: 'Live updates connected',
    description: 'desc',
  });
  start = vi.fn(() => Promise.resolve());
  stop = vi.fn();
  revokeAccess = vi.fn();
}

describe('Sos page', () => {
  let fixture: ComponentFixture<Sos>;
  let realtime: FakeRealtime;
  let list$: Observable<unknown>;
  let api: {
    getRequests: ReturnType<typeof vi.fn>;
    acknowledge: ReturnType<typeof vi.fn>;
    updateStatus: ReturnType<typeof vi.fn>;
    dispatch: ReturnType<typeof vi.fn>;
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const click = (selector: string, label?: string) => {
    const candidates = Array.from(el().querySelectorAll<HTMLElement>(selector));
    const target = label
      ? candidates.find((c) => (c.textContent ?? '').includes(label))
      : candidates[0];
    expect(target, `${selector} ${label ?? ''}`).toBeTruthy();
    (target as HTMLElement).click();
    fixture.detectChanges();
  };

  async function create(dispatchEnabled = false) {
    realtime = new FakeRealtime();
    api = {
      getRequests: vi.fn(() => list$),
      acknowledge: vi.fn(() => of(sosInStatus('Acknowledged'))),
      updateStatus: vi.fn(),
      dispatch: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [Sos],
      providers: [
        SosStateService,
        { provide: SosApiService, useValue: api },
        { provide: SosRealtimeService, useValue: realtime },
        {
          provide: BookingActionApiService,
          useValue: {
            getMechanics: () =>
              of([
                { id: MECHANIC_1, name: 'Mech One', phone: '1', employeeCode: 'E1', onDuty: true, activeJobs: 2 },
              ]),
          },
        },
        { provide: SOS_DISPATCH_EXECUTION, useValue: dispatchEnabled },
      ],
    });
    TestBed.inject(SessionService).setSession(makeSession());
    fixture = TestBed.createComponent(Sos);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    list$ = of([
      sosInStatus('Received', SOS_A, { customerName: 'Alice Test', category: 'FlatTyre' }),
      sosInStatus('Resolved', SOS_B, { customerName: 'Bob Test', category: 'Accident' }),
    ]);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('shows the loading state before data arrives', async () => {
    list$ = new Subject<never>();
    await create();
    expect(el().querySelector('fx-loading-state')).toBeTruthy();
  });

  it('renders requests, status badges and live connection state', async () => {
    await create();
    expect(text()).toContain('Alice Test');
    expect(text()).toContain('Bob Test');
    expect(text()).toContain('Live updates connected');
    expect(api.getRequests).toHaveBeenCalledWith(true);
    expect(realtime.start).toHaveBeenCalledTimes(1);
  });

  it('shows the empty state', async () => {
    list$ = of([]);
    await create();
    expect(el().querySelector('fx-empty-state')).toBeTruthy();
    expect(text()).toContain('No open SOS requests');
  });

  it('shows an error state and retries only when asked', async () => {
    list$ = throwError(() => new ApiError(500, 'SERVER_ERROR', 'x'));
    await create();
    expect(el().querySelector('fx-error-state')).toBeTruthy();
    expect(api.getRequests).toHaveBeenCalledTimes(1);
  });

  it('shows a restricted state for 403 and closes the live connection', async () => {
    list$ = throwError(() => new ApiError(403, 'FORBIDDEN', 'x'));
    await create();
    expect(text()).toContain('Access restricted');
    expect(realtime.revokeAccess).toHaveBeenCalled();
  });

  it('labels the recent view as limited to 100 requests', async () => {
    await create();
    expect(el().querySelector('[data-testid="recent-limit"]')).toBeNull();
    click('.view-tab', 'Recent requests');
    expect(api.getRequests).toHaveBeenLastCalledWith(false);
    const note = el().querySelector('[data-testid="recent-limit"]');
    expect(note?.textContent).toContain('limited to 100');
  });

  it('filters by search text and status within the loaded dataset', async () => {
    await create();
    const search = el().querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'alice';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(text()).toContain('Alice Test');
    expect(text()).not.toContain('Bob Test');
    search.value = 'nobody';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(text()).toContain('No matching requests');
    expect(api.getRequests).toHaveBeenCalledTimes(1); // client-side only
  });

  it('shows details, coordinates, redaction and the status timeline', async () => {
    list$ = of([
      sosInStatus('Acknowledged', SOS_A, {
        driveSenseContext: 'DriveSense: last trip 5 km',
        note: 'Customer note here',
      }),
      sosInStatus('Received', SOS_B, { lat: null, lng: null }),
    ]);
    await create();
    click('.request-item', 'Test Customer');
    expect(text()).toContain('6.92710, 79.86120');
    expect(text()).toContain('DriveSense: last trip 5 km');
    expect(text()).toContain('Customer note here');
    expect(text()).toContain('Nobody assigned');
    const entries = el().querySelectorAll('.timeline-entry');
    expect(entries).toHaveLength(2);
    expect(entries[1].textContent).toContain('Acknowledged');
    // Premium integration: an explicit, validated Google Maps navigation link is offered (opened only by a click).
    expect(el().querySelector('a[href*="google.com/maps"]')?.getAttribute('href')).toContain('destination=6.927100,79.861200');
    const items = el().querySelectorAll<HTMLElement>('.request-item');
    items[1].click();
    fixture.detectChanges();
    expect(text()).toContain('Location not available');
  });

  it('renders text safely without interpreting markup', async () => {
    list$ = of([sosInStatus('Received', SOS_A, { customerName: '<img src=x onerror=alert(1)>' })]);
    await create();
    expect(el().querySelector('img')).toBeNull();
    expect(text()).toContain('<img src=x');
  });

  it('shows actions only for allowed transitions', async () => {
    await create();
    const actions = () =>
      Array.from(el().querySelectorAll('.row-actions fx-button button')).map(
        (b) => b.textContent?.trim(),
      );
    click('.request-item', 'Alice Test');
    expect(actions()).toEqual(['Acknowledge', 'Assign & dispatch', 'Mark Cancelled']);
    click('.request-item', 'Bob Test');
    expect(el().querySelector('[data-testid="read-only"]')).toBeTruthy();
    expect(actions()).toEqual([]);
  });

  it('requires confirmation before acknowledging and sends exactly one request', async () => {
    await create();
    click('.request-item', 'Alice Test');
    click('.row-actions fx-button button', 'Acknowledge');
    expect(api.acknowledge).not.toHaveBeenCalled();
    expect(document.querySelector('#sos-action-dialog')).toBeTruthy();
    const confirm = Array.from(el().querySelectorAll<HTMLElement>('[modal-footer] button')).find(
      (b) => b.textContent?.includes('Confirm'),
    )!;
    confirm.click();
    fixture.detectChanges();
    expect(api.acknowledge).toHaveBeenCalledTimes(1);
    expect(api.acknowledge).toHaveBeenCalledWith(SOS_A, null);
  });

  it('restricts dispatch with the documented backend blocker and never calls the API', async () => {
    list$ = of([sosInStatus('Received', SOS_A, { customerName: 'Alice Test' })]);
    await create(false);
    click('.request-item', 'Alice Test');
    expect(el().querySelector('[data-testid="dispatch-restricted"]')?.textContent).toContain(
      'does not yet verify',
    );
    click('.row-actions fx-button button', 'Assign');
    const dispatchButton = Array.from(el().querySelectorAll<HTMLButtonElement>('[modal-footer] button')).find(
      (b) => b.textContent?.includes('Dispatch'),
    )!;
    expect(dispatchButton.disabled).toBe(true);
    dispatchButton.click();
    expect(api.dispatch).not.toHaveBeenCalled();
  });

  it('lists the mechanic directory in the dispatch dialog', async () => {
    list$ = of([sosInStatus('Received', SOS_A, { customerName: 'Alice Test' })]);
    await create(false);
    click('.request-item', 'Alice Test');
    click('.row-actions fx-button button', 'Assign');
    expect(document.body.textContent).toContain('Mech One');
  });

  it('pauses actions while an unknown outcome is unresolved', async () => {
    await create();
    click('.request-item', 'Alice Test');
    api.acknowledge.mockReturnValue(throwError(() => new ApiError(500, 'SERVER_ERROR', 'x')));
    // reconciliation read never settles
    api.getRequests.mockReturnValue(new Subject());
    TestBed.inject(SosStateService).acknowledge(SOS_A, null);
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="unknown-outcome"]')).toBeTruthy();
    const buttons = Array.from(el().querySelectorAll<HTMLButtonElement>('.row-actions fx-button button'));
    const ack = buttons.find((b) => b.textContent?.includes('Acknowledge'));
    expect(ack?.disabled).toBe(true);
  });

  it('refreshes (coalesced) on realtime invalidation and on reconnect', async () => {
    vi.useFakeTimers();
    try {
      await create();
      const before = api.getRequests.mock.calls.length;
      realtime.invalidated.next({ sosId: SOS_A, receivedAtMs: 1 });
      realtime.invalidated.next({ sosId: SOS_A, receivedAtMs: 2 });
      realtime.connected.next({ reason: 'reconnected', atMs: 3 });
      vi.advanceTimersByTime(500);
      expect(api.getRequests.mock.calls.length).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops realtime and clears data on destroy', async () => {
    await create();
    const state = TestBed.inject(SosStateService);
    fixture.destroy();
    expect(realtime.stop).toHaveBeenCalled();
    expect(state.requests()).toEqual([]);
  });

  it('clears displayed data when the session ends', async () => {
    await create();
    expect(text()).toContain('Alice Test');
    TestBed.inject(SessionService).clearSession();
    TestBed.tick();
    fixture.detectChanges();
    expect(text()).not.toContain('Alice Test');
  });
});
