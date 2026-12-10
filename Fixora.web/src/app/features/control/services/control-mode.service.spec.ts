import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SessionService } from '../../../core/auth/session.service';
import { API_CONFIG } from '../../../core/config/api.config';
import { ControlModeService } from './control-mode.service';

const URL = 'https://api.example.test/api/v1/manager/control';
const raw = {
  mode: 'Manager', effectiveMode: 'Manager', reason: 'A manager is online', managersOnline: 1,
  managerLastSeenAt: '2026-12-01T09:00:00Z', autoSince: null, autoTakesOverAt: null,
  autoWhenAway: true, awayMinutes: 5, holdAboveRupees: 0, autoBookings: true, autoSos: true,
  unseenActions: 2, heldWaiting: 0,
  recent: [{ id: 'a1', at: '2026-12-01T09:30:00', kind: 'booking.confirmed', title: 'Booking confirmed', detail: 'Bay 1', entityId: null, jobCardId: null, held: false, seen: false }],
};

describe('ControlModeService', () => {
  let svc: ControlModeService;
  let http: HttpTestingController;
  const signedIn = signal(true);
  const session = {
    session: signal<object | null>({}),
    isAuthenticated: () => signedIn(),
    hasAnyRole: () => true,
  };

  beforeEach(() => {
    signedIn.set(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.example.test' } },
        { provide: SessionService, useValue: session },
      ],
    });
    svc = TestBed.inject(ControlModeService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    svc.stop();
    http.verify();
  });

  it('CM-01 reads the status when started', () => {
    svc.start();
    http.expectOne(URL).flush(raw);
    expect(svc.status()?.effectiveMode).toBe('Manager');
    expect(svc.status()?.recent[0].title).toBe('Booking confirmed');
  });

  it('CM-02 does nothing while nobody is signed in', () => {
    signedIn.set(false);
    svc.start();
    http.expectNone(URL);
    expect(svc.status()).toBeNull();
  });

  it('CM-03 switching to Auto keeps the other rules', () => {
    svc.start();
    http.expectOne(URL).flush(raw);
    svc.setMode('Auto');
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
    expect(put.request.body).toEqual({ mode: 'Auto', autoWhenAway: true, awayMinutes: 5, holdAboveRupees: 0, autoBookings: true, autoSos: true });
    put.flush({ ...raw, mode: 'Auto', effectiveMode: 'Auto', reason: 'Auto mode switched on by a manager' });
    expect(svc.status()?.effectiveMode).toBe('Auto');
    expect(svc.saving()).toBe(false);
  });

  it('CM-04 shows the server message when saving fails', () => {
    svc.start();
    http.expectOne(URL).flush(raw);
    svc.save({ mode: 'Manager', autoWhenAway: true, awayMinutes: 999, holdAboveRupees: 0, autoBookings: true, autoSos: true });
    http.expectOne((r) => r.method === 'PUT').flush(
      { status: 400, code: 'validation_failed', message: 'Away time must be between 1 and 240 minutes.' },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(svc.error()).toBe('Away time must be between 1 and 240 minutes.');
  });

  it('CM-05 marking seen clears the badge', () => {
    svc.start();
    http.expectOne(URL).flush(raw);
    svc.markSeen();
    http.expectOne(`${URL}/seen`).flush(null);
    expect(svc.status()?.unseenActions).toBe(0);
    expect(svc.status()?.recent.every((a) => a.seen)).toBe(true);
  });
});
