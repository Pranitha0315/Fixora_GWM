import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import {
  DriveSenseRequestError,
  DriveSenseResponseError,
} from '../models/drivesense.model';
import { DriveSenseApiService } from './drivesense-api.service';

const BASE = 'https://api.fixora.test';
const ROAD_STRESS_URL = `${BASE}/api/v1/manager/drivesense/road-stress`;

function validCell(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    geohash: 'tc8yv',
    lat: 9.646,
    lng: 80.0464,
    vehicles: 5,
    trips: 18,
    roughRoadPct: 45.2,
    potholesPer100Km: 12.5,
    level: 'medium',
    ...extra,
  };
}

describe('DriveSenseApiService', () => {
  let api: DriveSenseApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: BASE } },
      ],
    });

    api = TestBed.inject(DriveSenseApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('requests aggregated road stress for supported windows only', async () => {
    const promise = firstValueFrom(api.getRoadStress(30));

    const req = http.expectOne(
      request =>
        request.url === ROAD_STRESS_URL && request.params.get('days') === '30',
    );
    expect(req.request.method).toBe('GET');
    req.flush([validCell()]);

    const result = await promise;
    expect(result).toHaveLength(1);
    expect(result[0].geohash).toBe('tc8yv');
  });

  it('rejects unsupported window values before issuing HTTP requests', async () => {
    await expect(
      firstValueFrom(api.getRoadStress(14 as never)),
    ).rejects.toThrow(DriveSenseRequestError);

    http.expectNone(() => true);
  });

  it('rejects precise geohashes, duplicate cells, and PII payloads', async () => {
    const precisePromise = firstValueFrom(api.getRoadStress(7));
    http
      .expectOne(`${ROAD_STRESS_URL}?days=7`)
      .flush([validCell({ geohash: 'tc8yvp' })]);
    await expect(precisePromise).rejects.toThrow(DriveSenseResponseError);

    const dupPromise = firstValueFrom(api.getRoadStress(30));
    http
      .expectOne(`${ROAD_STRESS_URL}?days=30`)
      .flush([validCell({ geohash: 'tc8yv' }), validCell({ geohash: 'TC8YV' })]);
    await expect(dupPromise).rejects.toThrow(DriveSenseResponseError);

    const piiPromise = firstValueFrom(api.getRoadStress(90));
    http
      .expectOne(`${ROAD_STRESS_URL}?days=90`)
      .flush([validCell({ customerName: 'Kavitha' })]);
    await expect(piiPromise).rejects.toThrow(DriveSenseResponseError);
  });
});
