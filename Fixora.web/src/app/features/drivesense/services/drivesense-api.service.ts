import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { defer, map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';

import type {
  RoadStressCell,
  RoadStressWindow,
} from '../models/drivesense.model';
import {
  assertRoadStressWindow,
  validateRoadStressResponse,
} from '../utils/drivesense.validator';

const ROAD_STRESS_PATH = 'api/v1/manager/drivesense/road-stress';

/**
 * Read-only Manager DriveSense analytics API.
 *
 * Authentication stays in the existing auth interceptor.
 * Only aggregated coarse road-stress cells are requested; individual
 * vehicle telemetry endpoints are intentionally never called.
 */
@Injectable({
  providedIn: 'root',
})
export class DriveSenseApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  getRoadStress(
    days: RoadStressWindow,
  ): Observable<readonly RoadStressCell[]> {
    return defer(() => {
      const window = assertRoadStressWindow(days);

      return this.http.get<unknown>(
        this.apiUrl.resolve(ROAD_STRESS_PATH),
        { params: new HttpParams().set('days', String(window)) },
      );
    }).pipe(map(body => validateRoadStressResponse(body)));
  }
}
