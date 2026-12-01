import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, map } from 'rxjs';
import type { Observable } from 'rxjs';

import type { AuthGateway } from './auth-gateway';
import type { AuthSession } from '../models/auth-session.model';
import type { AuthRole } from '../models/auth-role.model';
import type { AuthUser } from '../models/auth-user.model';
import type { LoginCredentials } from '../models/login-credentials.model';

import { ApiUrlService } from '../config/api-url.service';
import { SKIP_AUTH } from '../interceptors/auth.interceptor';

interface ManagerLoginResponse {
  readonly accessToken: string;
  readonly accessTokenExpiresAt: string;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
  readonly userId: string;
  readonly role: string;
  readonly name: string;
}

@Injectable({
  providedIn: 'root',
})
export class HttpAuthGateway implements AuthGateway {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  login(credentials: LoginCredentials): Observable<AuthSession> {
    const email = credentials.email.trim();

    return defer(() =>
      this.http.post<ManagerLoginResponse>(
        this.apiUrl.resolve('api/v1/manager/auth/login'),
        {
          email,
          password: credentials.password,
        },
        {
          context: new HttpContext().set(SKIP_AUTH, true),
        },
      ),
    ).pipe(map((response) => this.toSession(response, email)));
  }

  refresh(refreshToken: string, user: AuthUser): Observable<AuthSession> {
    return defer(() =>
      this.http.post<ManagerLoginResponse>(
        this.apiUrl.resolve('api/v1/auth/refresh'),
        { refreshToken },
        {
          context: new HttpContext().set(SKIP_AUTH, true),
        },
      ),
    ).pipe(
      map((response) => {
        const session = this.toSession(response, user.email);
        if (session.user.id !== user.id) {
          throw new Error('Refreshed session belongs to a different user');
        }
        return session;
      }),
    );
  }

  logout(refreshToken: string): Observable<unknown> {
    return defer(() =>
      this.http.post(
        this.apiUrl.resolve('api/v1/auth/logout'),
        { refreshToken },
        {
          context: new HttpContext().set(SKIP_AUTH, true),
        },
      ),
    );
  }

  private toSession(response: ManagerLoginResponse, email: string): AuthSession {
    if (
      !response ||
      typeof response.accessToken !== 'string' ||
      !response.accessToken.trim() ||
      typeof response.userId !== 'string' ||
      !response.userId.trim() ||
      typeof response.name !== 'string' ||
      !response.name.trim() ||
      typeof response.accessTokenExpiresAt !== 'string'
    ) {
      throw new Error('Invalid authentication response');
    }

    const expiresAt = Date.parse(
      response.accessTokenExpiresAt,
    );

    if (
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now()
    ) {
      throw new Error('Invalid or expired access token');
    }

    const role = this.validateRole(response.role);

    const refreshToken =
      typeof response.refreshToken === 'string' && response.refreshToken.trim()
        ? response.refreshToken
        : undefined;
    const refreshExpiresAt =
      refreshToken && typeof response.refreshTokenExpiresAt === 'string'
        ? Date.parse(response.refreshTokenExpiresAt)
        : NaN;

    return {
      accessToken: response.accessToken,
      expiresAt,
      user: {
        id: response.userId,
        displayName: response.name,
        email,
        roles: [role],
      },
      ...(refreshToken ? { refreshToken } : {}),
      ...(Number.isFinite(refreshExpiresAt) ? { refreshExpiresAt } : {}),
    };
  }

  private validateRole(role: unknown): AuthRole {
    if (role === 'Owner' || role === 'Manager') {
      return role;
    }

    throw new Error('Access to Manager Portal is not permitted');
  }
}
