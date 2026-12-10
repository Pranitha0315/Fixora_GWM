import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';
import type { WeeklyMetrics } from '../models/report.model';
import { validateWeeklyMetrics } from '../utils/metrics-response.validator';

/**
 * GET api/v1/manager/advisor/metrics — the only verified reporting read.
 * It accepts no query parameters (no date range), so none are sent.
 */
@Injectable({ providedIn: 'root' })
export class ReportsApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  getMetrics(): Observable<WeeklyMetrics> {
    return defer(() =>
      this.http.get<unknown>(this.apiUrl.resolve('api/v1/manager/advisor/metrics')),
    ).pipe(map(validateWeeklyMetrics));
  }
}
