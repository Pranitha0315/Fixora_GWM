import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { SessionService } from '../../core/auth/session.service';
import { API_CONFIG } from '../../core/config/api.config';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../core/interceptors/error.interceptor';
import type { AuthRole } from '../../core/models/auth-role.model';
import { DRIVESENSE_ROUTES } from './drivesense.routes';

const BASE = 'https://api.fixora.test';
const ROAD_STRESS_URL = `${BASE}/api/v1/manager/drivesense/road-stress?days=30`;

@Component({ template: '<p>Login stub</p>' })
class LoginStub {}

function setRoleSession(
  session: SessionService,
  roles: readonly AuthRole[],
): void {
  session.setSession({
    accessToken: 'test-token',
    expiresAt: Date.now() + 60 * 60 * 1000,
    user: {
      id: 'user-1',
      displayName: 'Test User',
      email: 'user@fixora.test',
      roles,
    },
  });
}

describe('DriveSense routes', () => {
  let http: HttpTestingController;
  let session: SessionService;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: LoginStub },
          { path: 'drivesense', children: DRIVESENSE_ROUTES },
        ]),
        provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: BASE } },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    http.verify();
  });

  it('redirects unauthenticated visitors to login before issuing requests', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/drivesense');

    http.expectNone(() => true);
    expect(router.url).toBe('/login?returnUrl=%2Fdrivesense');
  });

  it('rejects non-manager roles before issuing requests', async () => {
    setRoleSession(session, ['PlatformAdmin']);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/drivesense');

    http.expectNone(() => true);
    expect(router.url).toBe('/login?reason=access-denied');
  });

  it('allows Manager access and requests only aggregate road stress', async () => {
    setRoleSession(session, ['Manager']);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/drivesense');

    const req = http.expectOne(ROAD_STRESS_URL);
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
    req.flush([
      {
        geohash: 'tc8yv',
        lat: 9.646,
        lng: 80.0464,
        vehicles: 5,
        trips: 34,
        roughRoadPct: 58.3,
        potholesPer100Km: 21.4,
        level: 'high',
      },
    ]);
    harness.detectChanges();

    expect(router.url).toBe('/drivesense');
    expect(harness.routeNativeElement?.textContent).toContain('tc8yv');
  });
});
