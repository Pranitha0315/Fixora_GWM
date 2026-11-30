import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../core/auth/session.service';
import { API_CONFIG } from '../../core/config/api.config';
import { ApiError } from '../../core/models/api-error.model';
import { makeSession } from '../billing/testing/billing.fixtures';
import { Reports } from './pages/reports/reports';
import { REPORTS_ROUTES } from './reports.routes';
import { ReportsApiService } from './services/reports-api.service';
import { ReportsStateService } from './services/reports-state.service';
import { rawMetrics } from './testing/reports.fixtures';
import { MetricsResponseError, validateWeeklyMetrics } from './utils/metrics-response.validator';

describe('metrics validator', () => {
  it('accepts a valid payload including zeros and empty collections', () => {
    const m = validateWeeklyMetrics(
      rawMetrics({ revenueThisWeek: 0, unpaidAmount: 0, slots: [], comebacks: [], stock: [] }),
    );
    expect(m.revenueThisWeek).toBe(0);
    expect(m.stock).toEqual([]);
  });

  it.each([
    ['bad weekStart', { weekStart: '28/11/2026' }],
    ['impossible weekStart', { weekStart: '2026-13-40' }],
    ['negative revenue', { revenueThisWeek: -1 }],
    ['NaN average', { averageJobValue: Number.NaN }],
    ['fractional count', { unpaidInvoices: 1.5 }],
    ['string amount', { unpaidAmount: '10' }],
    ['slots not array', { slots: {} }],
    ['bad slot', { slots: [{ day: 1 }] }],
    ['bad mechanic id', { comebacks: [{ mechanicId: 'x', name: 'a', comebacks: 0, jobs: 0, services: [] }] }],
    ['bad services', { comebacks: [{ mechanicId: '33333333-3333-4333-8333-333333333333', name: 'a', comebacks: 0, jobs: 0, services: [1] }] }],
    ['bad part id', { stock: [{ partId: 'x', name: 'a', quantity: 1, daysLeft: 1, jobsLastMonth: 0, unitCost: 1 }] }],
    ['missing field', { noShowsLast4Weeks: undefined }],
  ])('rejects %s', (_n, o) => {
    expect(() => validateWeeklyMetrics(rawMetrics(o))).toThrow(MetricsResponseError);
  });

  it('rejects duplicate mechanics and parts, and non-object roots', () => {
    const raw = rawMetrics() as { comebacks: unknown[]; stock: unknown[] };
    expect(() => validateWeeklyMetrics(rawMetrics({ comebacks: [raw.comebacks[0], raw.comebacks[0]] }))).toThrow(/duplicate/);
    expect(() => validateWeeklyMetrics(rawMetrics({ stock: [raw.stock[0], raw.stock[0]] }))).toThrow(/duplicate/);
    for (const v of [null, [], 'x', 1]) {
      expect(() => validateWeeklyMetrics(v)).toThrow(MetricsResponseError);
    }
  });
});

describe('ReportsApiService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
      ],
    });
  });

  it('GETs advisor/metrics with no query parameters (no date range exists)', () => {
    const http = TestBed.inject(HttpTestingController);
    const next = vi.fn();
    TestBed.inject(ReportsApiService).getMetrics().subscribe(next);
    const req = http.expectOne('https://api.fixora.test/api/v1/manager/advisor/metrics');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual([]);
    req.flush(rawMetrics());
    expect(next).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it('rejects malformed responses', () => {
    const http = TestBed.inject(HttpTestingController);
    const error = vi.fn();
    TestBed.inject(ReportsApiService).getMetrics().subscribe({ error });
    http.expectOne('https://api.fixora.test/api/v1/manager/advisor/metrics').flush({});
    expect(error).toHaveBeenCalledTimes(1);
  });
});

describe('Reports state and page', () => {
  let metrics$: Observable<unknown>;
  let getMetrics: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    metrics$ = of(validateWeeklyMetrics(rawMetrics()));
    getMetrics = vi.fn(() => metrics$);
    TestBed.configureTestingModule({
      imports: [Reports],
      providers: [ReportsStateService, { provide: ReportsApiService, useValue: { getMetrics } }],
    });
    TestBed.inject(SessionService).setSession(makeSession());
  });
  afterEach(() => TestBed.resetTestingModule());

  async function render() {
    const fixture = TestBed.createComponent(Reports);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('renders metrics, labels date filters and analytics as unavailable', async () => {
    const fixture = await render();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Rs 15,000.50');
    expect(text).toContain('Mech One');
    expect(text).toContain('Filter');
    expect(fixture.nativeElement.querySelector('[data-testid="date-filter-unavailable"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="analytics-unavailable"]')?.textContent).toContain('No figures are shown');
    expect(fixture.nativeElement.querySelector('input[type="date"]')).toBeNull();
  });

  it('renders backend fractions (idle share, comeback rate) as percentages', async () => {
    const fixture = await render();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('40.0%');
    expect(text).toContain('5.0%');
    expect(text).not.toContain('0.4');
  });

  it('V2: draws the revenue comparison, heatmap, donut and gauge with text alternatives', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[aria-label^="Revenue comparison"]')?.getAttribute('aria-label')).toContain('Rs 15,000.50');
    expect(el.querySelectorAll('.heat-cell').length).toBeGreaterThan(0);
    expect(el.querySelector('.heat-cell')?.textContent).toContain('40.0%');
    expect(el.querySelector('svg.donut')?.getAttribute('aria-label')).toContain('40 appointments');
    expect(el.querySelector('svg.gauge')?.getAttribute('aria-label')).toContain('5.0%');
    expect(el.textContent).toContain('presentation aid only');
    expect(el.querySelector('.slot-details table')).toBeTruthy();
  });

  it('shows a loading state', async () => {
    metrics$ = new Subject<never>();
    const fixture = await render();
    expect(fixture.nativeElement.querySelector('fx-loading-state')).toBeTruthy();
  });

  it('shows an error state while analytics stay independently unavailable', async () => {
    metrics$ = throwError(() => new ApiError(500, 'SERVER_ERROR', 'x'));
    const fixture = await render();
    expect(fixture.nativeElement.querySelector('fx-error-state')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="analytics-unavailable"]')).toBeTruthy();
  });

  it('shows a restricted state for 403', async () => {
    metrics$ = throwError(() => new ApiError(403, 'FORBIDDEN', 'x'));
    const fixture = await render();
    expect(fixture.nativeElement.textContent).toContain('Access restricted');
  });

  it('ignores stale responses and clears data on logout and account switch', async () => {
    const fixture = await render();
    const state = TestBed.inject(ReportsStateService);
    expect(state.metrics()).not.toBeNull();
    const late = new Subject<unknown>();
    metrics$ = late;
    state.load();
    TestBed.inject(SessionService).setSession(makeSession('mgr-002'));
    TestBed.tick();
    late.next(validateWeeklyMetrics(rawMetrics()));
    expect(state.metrics()).toBeNull();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Rs 15,000.50');
    TestBed.inject(SessionService).clearSession();
    TestBed.tick();
    expect(state.metrics()).toBeNull();
  });

  it('keeps the route lazy and scoped', async () => {
    expect(REPORTS_ROUTES[0].providers).toEqual([ReportsStateService]);
    expect(await (REPORTS_ROUTES[0].loadComponent as () => Promise<unknown>)()).toBe(Reports);
  });
});
