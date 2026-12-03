import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SessionService } from '../../../../core/auth/session.service';
import { API_CONFIG } from '../../../../core/config/api.config';
import { DriveSenseStateService } from '../../services/drivesense-state.service';
import { DriveSense } from './drivesense';

const BASE = 'https://api.fixora.test';
const ROAD_STRESS_URL = `${BASE}/api/v1/manager/drivesense/road-stress`;

function setManagerSession(session: SessionService): void {
  session.setSession({
    accessToken: 'manager-token',
    expiresAt: Date.now() + 60 * 60 * 1000,
    user: {
      id: 'mgr-1',
      displayName: 'Manager One',
      email: 'manager@fixora.test',
      roles: ['Manager'],
    },
  });
}

describe('DriveSense page', () => {
  let http: HttpTestingController;
  let session: SessionService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DriveSense],
      providers: [
        DriveSenseStateService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: BASE } },
      ],
    }).compileComponents();

    session = TestBed.inject(SessionService);
    setManagerSession(session);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('renders unavailable score/wear panel and aggregated heatmap without client privacy floor toggles', () => {
    const fixture = TestBed.createComponent(DriveSense);
    fixture.detectChanges();

    http.expectOne(`${ROAD_STRESS_URL}?days=30`).flush([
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
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Aggregated fleet score and wear charts are unavailable');
    expect(text).not.toContain('At least 3 vehicles');
    expect(text).not.toContain('At least 5 vehicles');
    expect(text).toContain('tc8yv');
  });

  it('supports arrow-key and roving tabindex keyboard navigation on filter radiogroups', () => {
    const fixture = TestBed.createComponent(DriveSense);
    fixture.detectChanges();

    http.expectOne(`${ROAD_STRESS_URL}?days=30`).flush([]);
    fixture.detectChanges();

    const windowGroup = fixture.nativeElement.querySelector(
      '[aria-label="Road-stress window"]',
    ) as HTMLElement;
    const windowButtons = Array.from(
      windowGroup.querySelectorAll('[role="radio"]'),
    ) as HTMLButtonElement[];

    expect(windowButtons.map(btn => btn.getAttribute('tabindex'))).toEqual([
      '-1',
      '0',
      '-1',
    ]);

    windowGroup.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    fixture.detectChanges();

    http.expectOne(`${ROAD_STRESS_URL}?days=90`).flush([]);
    fixture.detectChanges();

    expect(windowButtons[2].getAttribute('aria-checked')).toBe('true');
    expect(windowButtons.map(btn => btn.getAttribute('tabindex'))).toEqual([
      '-1',
      '-1',
      '0',
    ]);

    const levelGroup = fixture.nativeElement.querySelector(
      '[aria-label="Road-stress level"]',
    ) as HTMLElement;
    const levelButtons = Array.from(
      levelGroup.querySelectorAll('[role="radio"]'),
    ) as HTMLButtonElement[];

    levelGroup.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
    );
    fixture.detectChanges();

    expect(levelButtons[3].getAttribute('aria-checked')).toBe('true');
  });

  it('hides rendered heatmap data immediately on logout', () => {
    const fixture = TestBed.createComponent(DriveSense);
    fixture.detectChanges();

    http.expectOne(`${ROAD_STRESS_URL}?days=30`).flush([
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
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('tc8yv');

    session.clearSession();
    TestBed.flushEffects();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('tc8yv');
    expect(fixture.nativeElement.textContent).toContain(
      'Your session is no longer authorized',
    );
  });
});
