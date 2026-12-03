import { HttpBackend, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, throwError } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';

const AUTH_API = 'api/v1/manager/auth';

export interface CodeSent {
  readonly email: string;
  readonly expiresAt: string;
  /** Demo only (backend has no mail server): the code, shown on screen. */
  readonly devCode: string | null;
}

/** A refusal the person can act on, in the server's own words. */
export class PasswordResetError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'PasswordResetError';
  }
}

/**
 * Owner / manager password recovery (anonymous). Uses a client without the app
 * interceptors: there is no session to attach, and the screens need the server's
 * exact message ("Wrong code. 3 attempt(s) left.").
 */
@Injectable({ providedIn: 'root' })
export class PasswordResetApiService {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly apiUrl = inject(ApiUrlService);

  sendCode(email: string): Observable<CodeSent> {
    return this.http.post<unknown>(this.apiUrl.resolve(`${AUTH_API}/forgot-password`), { email }).pipe(
      map((raw) => {
        const r = (raw ?? {}) as Record<string, unknown>;
        return {
          email: typeof r['email'] === 'string' ? r['email'] : email,
          expiresAt: typeof r['expiresAt'] === 'string' ? r['expiresAt'] : '',
          devCode: typeof r['devCode'] === 'string' ? r['devCode'] : null,
        };
      }),
      catchError((e: unknown) => throwError(() => toResetError(e))),
    );
  }

  reset(email: string, code: string, newPassword: string): Observable<void> {
    return this.http
      .post<unknown>(this.apiUrl.resolve(`${AUTH_API}/reset-password`), { email, code, newPassword })
      .pipe(
        map(() => undefined),
        catchError((e: unknown) => throwError(() => toResetError(e))),
      );
  }
}

function toResetError(e: unknown): PasswordResetError {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return new PasswordResetError(0, 'network', 'Cannot reach the server. Check that the backend is running.');
    if (e.status === 429) return new PasswordResetError(429, 'rate_limited', 'Too many tries. Wait a minute and try again.');
    const body = (e.error ?? {}) as Record<string, unknown>;
    const message = typeof body['message'] === 'string' && body['message'] ? body['message'] : 'Something went wrong. Try again.';
    return new PasswordResetError(e.status, typeof body['code'] === 'string' ? body['code'] : 'error', message);
  }
  return new PasswordResetError(-1, 'error', 'Something went wrong. Try again.');
}
