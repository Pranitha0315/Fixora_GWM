import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';

import type { AuthSession } from '../models/auth-session.model';
import type { AuthUser } from '../models/auth-user.model';
import type { LoginCredentials } from '../models/login-credentials.model';

export interface AuthGateway {
  login(credentials: LoginCredentials): Observable<AuthSession>;
  /** Swaps a refresh token for a new session (same user). */
  refresh?(refreshToken: string, user: AuthUser): Observable<AuthSession>;
  /** Revokes the refresh token on the server. */
  logout?(refreshToken: string): Observable<unknown>;
}

export const AUTH_GATEWAY = new InjectionToken<AuthGateway>(
  'FIXORA_AUTH_GATEWAY',
);
