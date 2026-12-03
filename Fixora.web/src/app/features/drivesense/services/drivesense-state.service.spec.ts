import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SessionService } from '../../../core/auth/session.service';
import { API_CONFIG } from '../../../core/config/api.config';
import type { AuthRole } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import { DriveSenseStateService } from './drivesense-state.service';

const BASE = 'https://api.fixora.test';
const ROAD_STRESS_URL = `${BASE}/api/v1/manager/drivesense/road-stress`;

function makeSession(
  id: string,
  roles: readonly AuthRole[] = ['Manager'],
  token = `token-${id}`,
): AuthSession {
  return {
    accessToken: token,
    expiresAt: Date.now() + 60 * 60 * 1000,
    user: {
      id,
      displayName: `User ${id}`,
      email: `${id}@fixora.test`,
      roles,
    },
  };
}

function cell(
  geohash: string,
  lat: number,
  lng: number,
  level: 'low' | 'medium' | 'high' = 'high',
): Record<string, unknown> {
  return {
    geohash,
    lat,
    lng,
    vehicles: 4,
    trips: 12,
    roughRoadPct: level === 'high' ? 62 : level === 'medium' ? 35 : 12,
    potholesPer100Km: level === 'high' ? 25 : level === 'medium' ? 12 : 2,
    level,
  };
}

describe('DriveSenseStateService', () => {
  let state: DriveSenseStateService;
  let session: SessionService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        DriveSenseStateService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: BASE } },
      ],
    });

    session = TestBed.inject(SessionService);
    session.setSession(makeSession('mgr-1', ['Manager']));
    state = TestBed.inject(DriveSenseStateService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('loads only the aggregate road-stress endpoint and never fetches individual vehicles or jobs', () => {
    state.load();

    const requests = http.match(() => true);
    expect(requests).toHaveLength(1);
    expect(requests[0].request.url).toBe(ROAD_STRESS_URL);
    expect(requests[0].request.params.get('days')).toBe('30');

    requests[0].flush([cell('tc8yv', 9.646, 80.0464, 'high')]);

    expect(state.mapPhase()).toBe('ready');
    expect(state.cells()).toHaveLength(1);
    expect(state.aggregateUnavailable.backendDependency).toContain(
      'api/v1/manager/drivesense/road-stress',
    );
  });

  it('blocks requests before HTTP dispatch when unauthenticated or lacking manager role', () => {
    session.clearSession();
    state.load();
    http.expectNone(() => true);
    expect(state.mapPhase()).toBe('error');
    expect(state.mapError()?.requiresSignIn).toBe(true);

    session.setSession(makeSession('admin-1', ['PlatformAdmin']));
    state.load();
    http.expectNone(() => true);
    expect(state.mapPhase()).toBe('error');
    expect(state.mapError()?.kind).toBe('forbidden');
  });

  it('clears state, resets filters, and cancels in-flight requests on logout', () => {
    state.setLevelFilter('high');
    state.setWindow(7);

    const pending = http.expectOne(`${ROAD_STRESS_URL}?days=7`);
    expect(pending.request.url).toBe(ROAD_STRESS_URL);

    session.clearSession();
    TestBed.flushEffects();

    expect(pending.cancelled).toBe(true);
    expect(state.cells()).toEqual([]);
    expect(state.levelFilter()).toBe('all');
    expect(state.window()).toBe(30);
    expect(state.mapPhase()).toBe('error');
    expect(state.mapError()?.requiresSignIn).toBe(true);
  });

  it('isolates data and cancels stale requests across direct account/tenant switches', () => {
    state.load();
    const reqA = http.expectOne(`${ROAD_STRESS_URL}?days=30`);
    reqA.flush([cell('tc8yv', 9.646, 80.0464, 'high')]);
    expect(state.cells().map(item => item.geohash)).toEqual(['tc8yv']);

    state.setLevelFilter('high');
    state.setWindow(90);
    const reqA90 = http.expectOne(`${ROAD_STRESS_URL}?days=90`);

    // Direct switch to another manager/tenant without intermediate clearSession()
    session.setSession(makeSession('mgr-2', ['Owner'], 'tenant-2-token'));
    TestBed.flushEffects();

    expect(reqA90.cancelled).toBe(true);
    expect(state.cells()).toEqual([]);
    expect(state.levelFilter()).toBe('all');
    expect(state.window()).toBe(30);

    // Reloaded automatically for mgr-2 with default 30-day window
    const reqB = http.expectOne(`${ROAD_STRESS_URL}?days=30`);
    reqB.flush([cell('tc8zr', 9.7339, 80.1343, 'medium')]);

    expect(state.mapPhase()).toBe('ready');
    expect(state.cells().map(item => item.geohash)).toEqual(['tc8zr']);
  });

  it('prevents stale responses when switching windows rapidly', () => {
    state.setWindow(7);
    const req7 = http.expectOne(`${ROAD_STRESS_URL}?days=7`);

    state.setWindow(90);
    const req90 = http.expectOne(`${ROAD_STRESS_URL}?days=90`);

    expect(req7.cancelled).toBe(true);
    req90.flush([cell('tc8ys', 9.6021, 80.0024, 'low')]);

    expect(state.window()).toBe(90);
    expect(state.mapPhase()).toBe('ready');
    expect(state.cells().map(item => item.geohash)).toEqual(['tc8ys']);
  });

  it('keeps projected heatmap point coordinates stable across level filter changes', () => {
    state.load();
    http
      .expectOne(`${ROAD_STRESS_URL}?days=30`)
      .flush([
        cell('tc8yv', 9.646, 80.0464, 'high'),
        cell('tc8ys', 9.6021, 80.0024, 'low'),
        cell('tc8zr', 9.7339, 80.1343, 'medium'),
      ]);

    const allCoords = new Map(
      state.roadStress().points.map(point => [point.geohash, { x: point.x, y: point.y }]),
    );

    state.setLevelFilter('high');
    const highPoints = state.roadStress().points;
    expect(highPoints).toHaveLength(1);
    expect({ x: highPoints[0].x, y: highPoints[0].y }).toEqual(
      allCoords.get('tc8yv'),
    );
  });
});
