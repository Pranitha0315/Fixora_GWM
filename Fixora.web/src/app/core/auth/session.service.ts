import { computed, Injectable, signal } from '@angular/core';

import type { AuthRole } from '../models/auth-role.model';
import type { AuthSession } from '../models/auth-session.model';
import type { AuthUser } from '../models/auth-user.model';

/** Where a signed-in session is kept between page loads. */
export type SessionPersistence = 'none' | 'tab' | 'device';

const STORAGE_KEY = 'fixora.manager.session';

@Injectable({
  providedIn: 'root',
})
export class SessionService {
  private readonly sessionState = signal<AuthSession | null>(null);
  private persistence: SessionPersistence = 'none';
  /** True once this page has written or read a saved session (so clear knows to remove it). */
  private touchedStorage = false;

  readonly session = this.sessionState.asReadonly();

  readonly user = computed(() => this.sessionState()?.user ?? null);

  /**
   * @param persistence 'device' = Remember Me (localStorage, survives closing the browser),
   *                    'tab' = this browser tab only (sessionStorage, survives refresh),
   *                    'none' = memory only.
   */
  setSession(session: AuthSession, persistence?: SessionPersistence): void {
    if (
      !session.accessToken.trim() ||
      !Number.isFinite(session.expiresAt) ||
      session.expiresAt <= Date.now()
    ) {
      this.clearSession();
      throw new Error('Invalid or expired authentication session');
    }

    if (persistence !== undefined) {
      this.persistence = persistence;
    }

    this.sessionState.set(session);
    this.writeStorage(session);
  }

  /**
   * Reads a session saved by an earlier page load. Returns it even when the
   * access token has expired, so the caller can use its refresh token.
   */
  loadStoredSession(): AuthSession | null {
    for (const [persistence, storage] of this.storages()) {
      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (!raw) {
          continue;
        }

        const parsed = JSON.parse(raw) as Partial<AuthSession>;
        if (
          typeof parsed.accessToken !== 'string' ||
          typeof parsed.expiresAt !== 'number' ||
          !parsed.user ||
          typeof parsed.user.id !== 'string' ||
          !Array.isArray(parsed.user.roles)
        ) {
          storage.removeItem(STORAGE_KEY);
          continue;
        }

        this.persistence = persistence;
        this.touchedStorage = true;
        return parsed as AuthSession;
      } catch {
        // Storage blocked or corrupt entry: ignore it.
      }
    }

    return null;
  }

  isAuthenticated(): boolean {
    const session = this.sessionState();

    return (
      session !== null &&
      session.accessToken.trim().length > 0 &&
      session.expiresAt > Date.now()
    );
  }

  getAccessToken(): string | null {
    if (!this.isAuthenticated()) {
      return null;
    }

    return this.sessionState()?.accessToken ?? null;
  }

  getRefreshToken(): string | null {
    const session = this.sessionState();
    if (
      !session?.refreshToken ||
      (session.refreshExpiresAt !== undefined && session.refreshExpiresAt <= Date.now())
    ) {
      return null;
    }

    return session.refreshToken;
  }

  getUser(): AuthUser | null {
    if (!this.isAuthenticated()) {
      return null;
    }

    return this.sessionState()?.user ?? null;
  }

  hasRole(role: AuthRole): boolean {
    return this.getUser()?.roles.includes(role) ?? false;
  }

  hasAnyRole(roles: readonly AuthRole[]): boolean {
    return roles.some((role) => this.hasRole(role));
  }

  clearSession(): void {
    this.sessionState.set(null);
    this.persistence = 'none';

    if (!this.touchedStorage) {
      return;
    }
    this.touchedStorage = false;

    for (const [, storage] of this.storages()) {
      try {
        storage.removeItem(STORAGE_KEY);
      } catch {
        // Storage may be unavailable.
      }
    }
  }

  private writeStorage(session: AuthSession): void {
    const target =
      this.persistence === 'device'
        ? this.local()
        : this.persistence === 'tab'
          ? this.sessionStore()
          : null;

    if (!target) {
      return;
    }

    this.touchedStorage = true;

    try {
      target.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Storage may be full or blocked; the session still works in memory.
    }
  }

  private storages(): [SessionPersistence, Storage][] {
    const list: [SessionPersistence, Storage][] = [];
    const tab = this.sessionStore();
    const device = this.local();
    if (tab) list.push(['tab', tab]);
    if (device) list.push(['device', device]);
    return list;
  }

  private local(): Storage | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  }

  private sessionStore(): Storage | null {
    try {
      return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch {
      return null;
    }
  }
}
