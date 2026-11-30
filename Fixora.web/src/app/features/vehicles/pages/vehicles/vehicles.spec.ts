import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { API_CONFIG } from '../../../../core/config/api.config';
import { authInterceptor } from '../../../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../../../core/interceptors/error.interceptor';

import { VehicleStateService } from '../../services/vehicle-state.service';
import { Vehicles } from './vehicles';

const BASE = 'https://api.fixora.test';
const LIST_URL = `${BASE}/api/v1/manager/jobs?activeOnly=false`;
const VEHICLE_ID = '44444444-4444-4444-8444-444444444444';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const JOB_ID = '11111111-1111-4111-8111-111111111111';

function job(status = 'Inspecting'): Record<string, unknown> {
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
    status,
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

describe('Vehicles', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Vehicles],
      providers: [
        VehicleStateService,
        provideRouter([]),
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

  it('renders the bounded vehicle list and labels client-side search', async () => {
    const fixture = TestBed.createComponent(Vehicles);
    fixture.detectChanges();
    http.expectOne(LIST_URL).flush([job()]);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('NP CAB-4521');
    expect(text).toContain('Kavitha');
    expect(text).toContain('not a complete vehicle inventory');
    expect(text).toContain('client-side');
    expect(fixture.nativeElement.querySelector('[data-testid="vehicles-empty"]')).toBeNull();
  });

  it('shows an empty state when the job list has no vehicles', async () => {
    const fixture = TestBed.createComponent(Vehicles);
    fixture.detectChanges();
    http.expectOne(LIST_URL).flush([]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      fixture.nativeElement.querySelector('[data-testid="vehicles-empty"]'),
    ).toBeTruthy();
  });

  it('shows a safe error and can retry a read', async () => {
    const fixture = TestBed.createComponent(Vehicles);
    fixture.detectChanges();
    http.expectOne(LIST_URL).flush(
      { message: 'token=secret' },
      { status: 500, statusText: 'Server Error' },
    );
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;

    expect(fixture.nativeElement.querySelector('[data-testid="vehicles-error"]')).toBeTruthy();
    expect(text).not.toContain('token=');

    fixture.componentInstance.refresh();
    http.expectOne(LIST_URL).flush([job()]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('NP CAB-4521');
  });

  it('filters the loaded rows by latest job status on the client', async () => {
    const fixture = TestBed.createComponent(Vehicles);
    fixture.detectChanges();
    http.expectOne(LIST_URL).flush([job('Inspecting')]);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.onStatusFilter({
      target: { value: 'Completed' },
    } as unknown as Event);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No vehicles match');
    expect(fixture.nativeElement.textContent).not.toContain('NP CAB-4521');
  });
});
