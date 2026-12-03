import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, convertToParamMap, ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';

import { API_CONFIG } from '../../../../core/config/api.config';
import { authInterceptor } from '../../../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../../../core/interceptors/error.interceptor';

import { VehicleStateService } from '../../services/vehicle-state.service';
import { VehicleDetail } from './vehicle-detail';

const BASE = 'https://api.fixora.test';
const LIST_URL = `${BASE}/api/v1/manager/jobs?activeOnly=false`;
const VEHICLE_ID = '44444444-4444-4444-8444-444444444444';
const JOB_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const SIGNED_URL =
  '/api/v1/media/0123456789abcdef0123456789abcdef.jpg?exp=1800000000&sig=' +
  'a1'.repeat(32);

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

describe('VehicleDetail', () => {
  let http: HttpTestingController;

  afterEach(() => {
    http.verify();
  });

  function setup(vehicleId: string | null): void {
    TestBed.configureTestingModule({
      imports: [VehicleDetail],
      providers: [
        VehicleStateService,
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: BASE } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap(vehicleId ? { vehicleId } : {})),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  }

  it('loads evidence metadata without rendering the signed URL', async () => {
    setup(VEHICLE_ID);
    const fixture = TestBed.createComponent(VehicleDetail);
    fixture.detectChanges();
    http.expectOne(LIST_URL).flush([job()]);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.loadEvidence(JOB_ID);
    fixture.detectChanges();

    http.expectOne(`${BASE}/api/v1/manager/jobs/${JOB_ID}`).flush({
      job: job(),
      timeline: [],
      issues: [
        {
          id: '77777777-7777-4777-8777-777777777777',
          component: 'Front Brakes',
          findingEn: 'Pads worn',
          findingTa: 'தேய்ந்துள்ளன',
          recommendationEn: 'Replace',
          recommendationTa: 'மாற்றவும்',
          severity: 'Urgent',
          mediaUrls: [SIGNED_URL],
          reportVersion: 1,
          confirmedAt: '2026-11-27T08:30:00Z',
        },
      ],
      proposals: [],
      changeRequests: [],
      invoice: null,
      queue: {
        jobId: JOB_ID,
        position: 1,
        etaAt: null,
        status: 'Inspecting',
        indicative: true,
      },
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const html = fixture.nativeElement.innerHTML as string;

    expect(fixture.nativeElement.textContent).toContain('Pads worn');
    expect(fixture.nativeElement.textContent).toContain('தேய்ந்துள்ளன');
    expect(fixture.nativeElement.textContent).toContain(
      'not a complete service history',
    );
    expect(fixture.nativeElement.textContent).toContain(
      'not the customer Evidence Passport',
    );
    expect(fixture.nativeElement.querySelector('[lang="ta"]')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Preview disabled');
    expect(html).not.toContain('sig=');
    expect(html).not.toContain('/api/v1/media');
  });

  it('does not request jobs when the route id is invalid', () => {
    setup('not-a-vehicle');
    const fixture = TestBed.createComponent(VehicleDetail);
    fixture.detectChanges();

    http.expectNone(() => true);
    expect(
      fixture.nativeElement.querySelector('[data-testid="vehicle-invalid-id"]'),
    ).toBeTruthy();
  });
});
