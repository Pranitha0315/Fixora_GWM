import { DestroyRef, inject, Injectable } from '@angular/core';
import { catchError, defer, firstValueFrom, map, throwError } from 'rxjs';
import type { Observable } from 'rxjs';

import { MANAGER_PORTAL_ROLES } from '../models/auth-role.model';
import type { AuthRole } from '../models/auth-role.model';
import type { AuthSession } from '../models/auth-session.model';
import type { AuthUser } from '../models/auth-user.model';
import type { LoginCredentials } from '../models/login-credentials.model';

import { AUTH_GATEWAY } from './auth-gateway';
import { SessionService } from './session.service';

/** Renew the access token this long before it expires. */
const REFRESH_EARLY_MS = 60_000;

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly gateway = inject(AUTH_GATEWAY);
  private readonly sessionService = inject(SessionService);
  private operationId = 0;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelRefreshTimer());
  }

  /**
   * @param rememberMe true = stay signed in after the browser is closed;
   *                   false = stay signed in only while this tab is open.
   */
  login(credentials: LoginCredentials, rememberMe = false): Observable<AuthUser> {
    return defer(() => {
      const currentOperation = ++this.operationId;

      this.cancelRefreshTimer();
      this.sessionService.clearSession();

      const email = credentials.email.trim();
      const password = credentials.password;

      if (!email || !password.trim()) {
        return throwError(
          () => new Error('Email and password are required'),
        );
      }

      return defer(() => this.gateway.login({ email, password })).pipe(
        map((session) => {
          if (currentOperation !== this.operationId) {
            throw new Error('Authentication request was superseded');
          }

          this.ensurePortalRole(session);

          this.sessionService.setSession(session, rememberMe ? 'device' : 'tab');
          this.scheduleRefresh(session);

          return session.user;
        }),
        catchError((error: unknown) => {
          if (currentOperation === this.operationId) {
            this.sessionService.clearSession();
          }

          return throwError(() => error);
        }),
      );
    });
  }

  /**
   * Called once when the app starts: brings back a session saved by an
   * earlier page load (refresh, or Remember Me after reopening the browser).
   * Never throws; on any problem the user simply sees the login page.
   */
  async restoreSession(): Promise<void> {
    const stored = this.sessionService.loadStoredSession();
    if (!stored) {
      return;
    }

    const operation = this.operationId;

    try {
      this.ensurePortalRole(stored);

      if (stored.expiresAt - Date.now() > REFRESH_EARLY_MS) {
        this.sessionService.setSession(stored);
        this.scheduleRefresh(stored);
        return;
      }

      const renewed = await this.renew(stored);
      if (operation !== this.operationId) {
        return;
      }
      if (renewed) {
        this.sessionService.setSession(renewed);
        this.scheduleRefresh(renewed);
        return;
      }

      if (stored.expiresAt > Date.now()) {
        this.sessionService.setSession(stored);
        return;
      }

      this.sessionService.clearSession();
    } catch {
      if (operation === this.operationId) {
        this.sessionService.clearSession();
      }
    }
  }

  logout(): void {
    this.operationId++;
    this.cancelRefreshTimer();

    const refreshToken = this.sessionService.getRefreshToken();
    this.sessionService.clearSession();

    if (refreshToken && this.gateway.logout) {
      try {
        this.gateway.logout(refreshToken).subscribe({ error: () => undefined });
      } catch {
        // Signing out locally must never fail.
      }
    }
  }

  isAuthenticated(): boolean {
    return this.sessionService.isAuthenticated();
  }

  getCurrentUser(): AuthUser | null {
    return this.sessionService.getUser();
  }

  hasRole(role: AuthRole): boolean {
    return this.sessionService.hasRole(role);
  }

  private ensurePortalRole(session: AuthSession): void {
    const allowed = session.user.roles.some((role) =>
      MANAGER_PORTAL_ROLES.includes(role),
    );

    if (!allowed) {
      throw new Error('Access to Manager Portal is not permitted');
    }
  }

  private async renew(session: AuthSession): Promise<AuthSession | null> {
    if (
      !this.gateway.refresh ||
      !session.refreshToken ||
      (session.refreshExpiresAt !== undefined && session.refreshExpiresAt <= Date.now())
    ) {
      return null;
    }

    try {
      const renewed = await firstValueFrom(
        this.gateway.refresh(session.refreshToken, session.user),
      );
      this.ensurePortalRole(renewed);
      return renewed;
    } catch {
      return null;
    }
  }

  /** Keeps an open session alive by renewing the access token before it runs out. */
  private scheduleRefresh(session: AuthSession): void {
    this.cancelRefreshTimer();

    if (!session.refreshToken || !this.gateway.refresh) {
      return;
    }

    const operation = this.operationId;
    const delay = Math.max(session.expiresAt - Date.now() - REFRESH_EARLY_MS, 5_000);

    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;

      // Another tab (Remember Me shares storage) may have renewed already.
      const latest = this.sessionService.loadStoredSession();
      const base =
        latest &&
        latest.user.id === session.user.id &&
        latest.expiresAt > session.expiresAt
          ? latest
          : session;

      if (base !== session && base.expiresAt - Date.now() > REFRESH_EARLY_MS) {
        try {
          this.sessionService.setSession(base);
          this.scheduleRefresh(base);
        } catch {
          // Leave the current session to expire normally.
        }
        return;
      }

      void this.renew(base).then((renewed) => {
        if (!renewed || operation !== this.operationId) {
          return;
        }
        try {
          this.sessionService.setSession(renewed);
          this.scheduleRefresh(renewed);
        } catch {
          // Leave the current session to expire normally.
        }
      });
    }, delay);
  }

  private cancelRefreshTimer(): void {
    if (this.refreshTimer !== null) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }
}
