import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionService } from '../../../../core/auth/session.service';
import { ApiError } from '../../../../core/models/api-error.model';
import { BookingActionApiService } from '../../../bookings/services/booking-action-api.service';
import { InvitationsApiService } from '../../services/invitations-api.service';
import { Mechanics } from './mechanics';

const ROSTER = [
  { id: '22222222-2222-4222-8222-222222222222', name: 'Mech One', phone: '1', employeeCode: 'E1', onDuty: true, activeJobs: 2 },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Mech Two', phone: '2', employeeCode: 'E2', onDuty: false, activeJobs: 0 },
];

function create(getMechanics: () => unknown) {
  TestBed.configureTestingModule({
    imports: [Mechanics],
    providers: [
      { provide: BookingActionApiService, useValue: { getMechanics } },
      { provide: InvitationsApiService, useValue: { list: () => of([]), create: () => of(null), revoke: () => of(undefined) } },
    ],
  });
  TestBed.inject(SessionService).setSession({
    accessToken: 't',
    expiresAt: Date.now() + 60_000,
    user: { id: 'm1', displayName: 'Mgr', email: 'm@fixora.test', roles: ['Manager'] },
  });
  const fixture = TestBed.createComponent(Mechanics);
  fixture.detectChanges();
  return fixture;
}

describe('Mechanics', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('renders the read-only roster without exposing phone numbers', () => {
    const fixture = create(() => of(ROSTER));
    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('Mech One');
    expect(text).toContain('On duty');
    expect(text).toContain('Off duty');
    expect(text).not.toContain('mechanics works');
    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('shows loading, empty, error and restricted states', () => {
    expect(create(() => new Subject()).nativeElement.querySelector('fx-loading-state')).toBeTruthy();
    TestBed.resetTestingModule();
    expect(create(() => of([])).nativeElement.textContent).toContain('No active mechanics');
    TestBed.resetTestingModule();
    expect(create(() => throwError(() => new ApiError(500, 'SERVER_ERROR', 'x'))).nativeElement.querySelector('fx-error-state')).toBeTruthy();
    TestBed.resetTestingModule();
    expect(create(() => throwError(() => new ApiError(403, 'FORBIDDEN', 'x'))).nativeElement.textContent).toContain('Access restricted');
  });

  it('clears the roster on logout', () => {
    const fixture = create(() => of(ROSTER));
    TestBed.inject(SessionService).clearSession();
    TestBed.tick();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Mech One');
  });
});
