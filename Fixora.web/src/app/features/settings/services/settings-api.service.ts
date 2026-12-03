import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';
import { SETTINGS_API, toService, toServiceList, toSettings } from '../models/settings.model';
import type { ServiceUpsert, WorkshopService, WorkshopSettings } from '../models/settings.model';

/** Workshop settings and the services catalog. No retries. */
@Injectable({ providedIn: 'root' })
export class SettingsApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  get(): Observable<WorkshopSettings> {
    return this.http.get<unknown>(this.apiUrl.resolve(SETTINGS_API)).pipe(map(toSettings));
  }

  /** Owner only (the server answers 403 for a manager). */
  save(body: WorkshopSettings): Observable<WorkshopSettings> {
    return this.http.put<unknown>(this.apiUrl.resolve(SETTINGS_API), body).pipe(map(toSettings));
  }

  services(): Observable<readonly WorkshopService[]> {
    return this.http.get<unknown>(this.apiUrl.resolve(`${SETTINGS_API}/services`)).pipe(map(toServiceList));
  }

  saveService(id: string | null, body: ServiceUpsert): Observable<WorkshopService> {
    const url = this.apiUrl.resolve(id ? `${SETTINGS_API}/services/${encodeURIComponent(id)}` : `${SETTINGS_API}/services`);
    const req = id ? this.http.put<unknown>(url, body) : this.http.post<unknown>(url, body);
    return req.pipe(
      map((raw) => {
        const s = toService(raw);
        if (!s) throw new Error('Invalid service');
        return s;
      }),
    );
  }
}
