import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SessionService } from '../../../core/auth/session.service';
import { API_CONFIG } from '../../../core/config/api.config';
import { authInterceptor } from '../../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../../core/interceptors/error.interceptor';

import { VehicleStateService } from './vehicle-state.service';

const BASE = 'https://api.fixora.test';
const LIST_URL = `${BASE}/api/v1/manager/jobs?activeOnly=false`;
const VEHICLE_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_VEHICLE = '33333333-3333-4333-8333-333333333333';
const JOB_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const SIGNED_URL =
  '/api/v1/media/0123456789abcdef0123456789abcdef.jpg?exp=1800000000&sig=' +
  'a1'.repeat(32);

function job(id = JOB_ID, vehicleId = VEHICLE_ID): Record<string, unknown> {
  return {
    id,
    number: 'JC-2026-0042',
    customerId: CUSTOMER_ID,
    customerName: 'Kavitha',
    vehicleId,
    vehicleLabel: 'Suzuki Wagon R (NP CAB-4521)',
    mechanicId: null,
    mechanicName: 'Ravi',
    bayId: null,
    bayName: null,
    status: 'Inspecting',
    priority: 1,
    queuePosition: 1,
    etaAt: null,
    estimatedMinutes: 90,
    elapsedMinutes: 10,
    createdAt: '2026-11-27T08:00:00Z',
    startedAt: '2026-11-27T08:15:00Z',
    completedAt: null,
    complaint: 'Brake squeal',
    managerNote: null,
  };
}

function detail(vehicleId = VEHICLE_ID): Record<string, unknown> {
  return {
    job: job(JOB_ID, vehicleId),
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
  };
}

describe('VehicleStateService', () => {
  let service: VehicleStateService;
  let http: HttpTestingController;
  let session: SessionService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        VehicleStateService,
        provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: BASE } },
      ],
    });

    service = TestBed.inject(VehicleStateService);
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
  });

  afterEach(() => {
    http.verify();
  });

  function signIn(): void {
    session.setSession({
      accessToken: 'test-access-token',
      expiresAt: Date.now() + 60_000,
      user: {
        id: 'test-manager-001',
        displayName: 'Test Manager',
        email: 'manager@example.test',
        roles: ['Manager'],
      },
    });
  }

  it('loads the bounded job list with activeOnly=false and an authorization header', () => {
    signIn();
    service.loadList();

    const request = http.expectOne(LIST_URL);

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe(
      'Bearer test-access-token',
    );
    expect(request.request.url).not.toContain('test-access-token');
    request.flush([job()]);

    expect(service.listPhase()).toBe('ready');
    expect(service.vehicles()).toHaveLength(1);
    expect(service.vehicles()[0].vehicleLabel).toContain('NP CAB-4521');
    expect(service.listBounded()).toBe(false);
  });

  it('does not call the API for an invalid vehicle id', () => {
    service.openVehicle('not-a-guid');

    http.expectNone(() => true);
    expect(service.routeIdState()).toBe('invalid');
    expect(service.selectedVehicleId()).toBeNull();
  });

  it('cancels a stale list response', () => {
    service.loadList();
    const first = http.expectOne(LIST_URL);
    service.loadList();

    expect(first.cancelled).toBe(true);
    http.expectOne(LIST_URL).flush([
      job(JOB_ID, VEHICLE_ID),
    ]);

    expect(service.vehicles()).toHaveLength(1);
  });

  it('maps an unauthorized response without leaking the backend body', () => {
    service.loadList();
    http.expectOne(LIST_URL).flush(
      { message: 'token=secret', code: 'secret_internal_code' },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(service.listPhase()).toBe('error');
    expect(service.listError()?.kind).toBe('unauthorized');
    expect(service.listError()?.requiresSignIn).toBe(true);
    expect(service.listError()?.message).not.toContain('token=');
    expect(service.listError()?.message).not.toContain('secret_internal_code');
  });

  it('clears vehicle data when the session ends', () => {
    signIn();
    TestBed.flushEffects();
    service.loadList();
    http.expectOne(LIST_URL).flush([job()]);
    expect(service.jobs()).toHaveLength(1);

    session.clearSession();
    TestBed.flushEffects();

    expect(service.jobs()).toEqual([]);
    expect(service.listError()?.requiresSignIn).toBe(true);
    expect(service.evidenceByJobId()).toEqual({});
  });

  it('keeps evidence metadata only when the job belongs to the selected vehicle', () => {
    service.openVehicle(VEHICLE_ID);
    http.expectOne(LIST_URL).flush([job()]);
    service.loadEvidence(JOB_ID);
    const request = http.expectOne(`${BASE}/api/v1/manager/jobs/${JOB_ID}`);

    expect(request.request.method).toBe('GET');
    request.flush(detail(VEHICLE_ID));

    const record = service.evidenceByJobId()[JOB_ID].record;
    const serialized = JSON.stringify(service.evidenceByJobId());

    expect(service.evidenceByJobId()[JOB_ID].phase).toBe('ready');
    expect(record?.findings[0].attachmentCount).toBe(1);
    expect(serialized).not.toContain('sig=');
    expect(serialized).not.toContain('/api/v1/media');
  });

  it('discards evidence when the job vehicle does not match', () => {
    service.openVehicle(VEHICLE_ID);
    http.expectOne(LIST_URL).flush([job()]);
    service.loadEvidence(JOB_ID);
    http
      .expectOne(`${BASE}/api/v1/manager/jobs/${JOB_ID}`)
      .flush(detail(OTHER_VEHICLE));

    expect(service.evidenceByJobId()[JOB_ID].phase).toBe('mismatch');
    expect(service.evidenceByJobId()[JOB_ID].record).toBeNull();
    expect(JSON.stringify(service.evidenceByJobId())).not.toContain('sig=');
  });

  it('does not load evidence for a job that is not in this vehicle history', () => {
    service.openVehicle(VEHICLE_ID);
    http.expectOne(LIST_URL).flush([job()]);
    service.loadEvidence('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

    http.expectNone(`${BASE}/api/v1/manager/jobs/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb`);
  });

  it('rejects a malformed list without keeping partial vehicles', () => {
    service.loadList();
    http.expectOne(LIST_URL).flush({ items: [job()] });

    expect(service.listPhase()).toBe('error');
    expect(service.vehicles()).toEqual([]);
    expect(service.listError()?.message).not.toContain('NP CAB-4521');
  });
});
