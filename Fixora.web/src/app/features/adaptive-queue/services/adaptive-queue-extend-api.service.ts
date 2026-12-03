import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';

/**
 * POST api/v1/manager/jobs/{id}/extend { extraMinutes, reason } — a running job
 * takes longer; the server recalculates the queue and every job behind it gets
 * a new indicative ready time (customers are told when it moves enough).
 */
@Injectable({ providedIn: 'root' })
export class AdaptiveQueueExtendApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  extend(jobId: string, extraMinutes: number, reason: string | null = null): Observable<void> {
    return this.http
      .post<unknown>(this.apiUrl.resolve(`api/v1/manager/jobs/${encodeURIComponent(jobId)}/extend`), { extraMinutes, reason })
      .pipe(map(() => undefined));
  }
}
