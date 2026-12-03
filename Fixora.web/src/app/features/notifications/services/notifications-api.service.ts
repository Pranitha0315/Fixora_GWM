import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';
import { INBOX_PAGE_SIZE, NOTIFICATIONS_API } from '../models/notification.model';
import type { InboxNotification } from '../models/notification.model';
import { validateNotificationList, validateUnreadCount } from '../utils/notification.validator';

/**
 * Typed access to the existing per-user notification endpoints. No retries;
 * mutations (`read`, `read-all`) only change the caller's own read flags.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  list(unreadOnly = false): Observable<readonly InboxNotification[]> {
    const params = new HttpParams().set('unreadOnly', String(unreadOnly)).set('take', INBOX_PAGE_SIZE);
    return this.http
      .get<unknown>(this.apiUrl.resolve(NOTIFICATIONS_API), { params })
      .pipe(map(validateNotificationList));
  }

  unreadCount(): Observable<number> {
    return this.http
      .get<unknown>(this.apiUrl.resolve(`${NOTIFICATIONS_API}/unread-count`))
      .pipe(map(validateUnreadCount));
  }

  markRead(id: string): Observable<void> {
    return this.http
      .post<void>(this.apiUrl.resolve(`${NOTIFICATIONS_API}/${encodeURIComponent(id)}/read`), null)
      .pipe(map(() => undefined));
  }

  markAllRead(): Observable<void> {
    return this.http
      .post<void>(this.apiUrl.resolve(`${NOTIFICATIONS_API}/read-all`), null)
      .pipe(map(() => undefined));
  }
}
