import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { API_CONFIG } from '../../core/config/api.config';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../core/interceptors/error.interceptor';

import { VEHICLES_ROUTES } from './vehicles.routes';

const BASE = 'https://api.fixora.test';
const LIST_URL = `${BASE}/api/v1/manager/jobs?activeOnly=false`;
const VEHICLE_ID = '44444444-4444-4444-8444-444444444444';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const JOB_ID = '11111111-1111-4111-8111-111111111111';

function job(): Record<string, unknown> {
  return {
    id: JOB_ID,
    number: 'JC-2026-0042',
    customerId: CUSTOMER_ID,
    customerName: 'Kavitha',
    vehicleId: VEHICLE_ID,
    vehicleLabel: 'Suzuki Wagon R (NP CAB-4521)',
    mechanicId: null,
    mechanicName: null,
    bayId: null,
    bayName: null,
    status: 'Inspecting',
    priority: 1,
    queuePosition: 1,
    etaAt: null,
    estimatedMinutes: 90,
    elapsedMinutes: 1,
    createdAt: '2026-11-27T08:00:00Z',
    startedAt: null,
    completedAt: null,
    complaint: 'Brake squeal',
    managerNote: null,
  };
}

describe('Vehicle routes', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'vehicles', children: VEHICLES_ROUTES }]),
        provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: BASE } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('opens the vehicle list on the manager jobs endpoint', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/vehicles');
    http.expectOne(LIST_URL).flush([job()]);
    harness.detectChanges();

    expect(harness.routeNativeElement?.textContent).toContain('NP CAB-4521');
  });

  it('opens a vehicle detail and its linked job without calling a vehicle endpoint', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/vehicles/${VEHICLE_ID}`);

    const requests = http.match(request => true);

    expect(requests.map(request => request.request.url)).toEqual([
      `${BASE}/api/v1/manager/jobs`,
    ]);
    expect(requests[0].request.params.get('activeOnly')).toBe('false');
    requests[0].flush([job()]);
    harness.detectChanges();

    expect(harness.routeNativeElement?.textContent).toContain('JC-2026-0042');
    expect(harness.routeNativeElement?.textContent).toContain('Brake squeal');
    expect(harness.routeNativeElement?.textContent).toContain('Service history');
  });

  it('rejects an invalid vehicle id before any request', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/vehicles/not-a-vehicle');

    http.expectNone(() => true);
    expect(harness.routeNativeElement?.textContent).toContain(
      'Invalid vehicle identifier',
    );
  });

  it('navigates from the list to a job card link on the detail page', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/vehicles/${VEHICLE_ID}`);
    http.expectOne(LIST_URL).flush([job()]);
    harness.detectChanges();

    const link = harness.routeNativeElement?.querySelector(
      `a[href="/job-cards/${JOB_ID}"]`,
    );

    expect(link).toBeTruthy();
    expect(harness.routeNativeElement?.querySelector('[data-testid="back-to-vehicles"]')).toBeTruthy();
  });
});
