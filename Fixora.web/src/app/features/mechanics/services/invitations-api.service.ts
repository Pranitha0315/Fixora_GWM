import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';
import { INVITATIONS_API, toInvitation, toInvitationList } from '../models/invitation.model';
import type { CreateInvitation, MechanicInvitation } from '../models/invitation.model';

/** Mechanic invitations: list, invite (7-day code), revoke. No retries. */
@Injectable({ providedIn: 'root' })
export class InvitationsApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  list(): Observable<readonly MechanicInvitation[]> {
    return this.http.get<unknown>(this.apiUrl.resolve(INVITATIONS_API)).pipe(map(toInvitationList));
  }

  create(body: CreateInvitation): Observable<MechanicInvitation> {
    return this.http.post<unknown>(this.apiUrl.resolve(INVITATIONS_API), body).pipe(
      map((raw) => {
        const inv = toInvitation(raw);
        if (!inv) throw new Error('Invalid invitation');
        return inv;
      }),
    );
  }

  /** Sends the invite SMS again (pending invites; the server must have an SMS gateway set up). */
  resendSms(id: string): Observable<MechanicInvitation> {
    return this.http.post<unknown>(this.apiUrl.resolve(`${INVITATIONS_API}/${encodeURIComponent(id)}/sms`), {}).pipe(
      map((raw) => {
        const inv = toInvitation(raw);
        if (!inv) throw new Error('Invalid invitation');
        return inv;
      }),
    );
  }

  revoke(id: string): Observable<void> {
    return this.http
      .delete<void>(this.apiUrl.resolve(`${INVITATIONS_API}/${encodeURIComponent(id)}`))
      .pipe(map(() => undefined));
  }
}
