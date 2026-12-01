import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { effect, inject, Injectable, Injector, signal, untracked } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import type { Subscription } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';
import { ApiUrlService } from '../../../core/config/api-url.service';
import { MANAGER_PORTAL_ROLES } from '../../../core/models/auth-role.model';
import { CONTROL_API, CONTROL_POLL_MS, settingsOf, toControlStatus } from '../models/control.model';
import type { ControlModeName, ControlStatus, ControlUpdate } from '../models/control.model';

/**
 * Manager mode / Auto mode for the header switch. Reads the status every
 * {@link CONTROL_POLL_MS} while a manager is signed in, because Auto mode can
 * start by itself when no manager has the dashboard open.
 */
@Injectable({ providedIn: 'root' })
export class ControlModeService implements OnDestroy {
  private readonly injector = inject(Injector);
  private readonly session = inject(SessionService);

  readonly status = signal<ControlStatus | null>(null);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  private timer: ReturnType<typeof setInterval> | null = null;
  private load: Subscription | null = null;

  constructor() {
    effect(() => {
      this.session.session();
      untracked(() => {
        if (!this.allowed()) this.stop();
      });
    });
  }

  private allowed(): boolean {
    return this.session.isAuthenticated() && this.session.hasAnyRole(MANAGER_PORTAL_ROLES);
  }

  private url(path = ''): string {
    return this.injector.get(ApiUrlService).resolve(`${CONTROL_API}${path}`);
  }

  private http(): HttpClient {
    return this.injector.get(HttpClient);
  }

  /** Idempotent. Does nothing until a manager is signed in. */
  start(): void {
    if (this.timer !== null || !this.allowed()) return;
    this.refresh();
    this.timer = setInterval(() => this.refresh(), CONTROL_POLL_MS);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.load?.unsubscribe();
    this.load = null;
    this.status.set(null);
    this.saving.set(false);
    this.error.set(null);
  }

  ngOnDestroy(): void {
    this.stop();
  }

  refresh(): void {
    if (!this.allowed()) {
      this.stop();
      return;
    }
    this.load?.unsubscribe();
    this.load = this.http().get<unknown>(this.url()).subscribe({
      next: (raw) => {
        const s = toControlStatus(raw);
        if (s) this.status.set(s);
      },
      error: () => this.error.set('Could not read the control mode.'),
    });
  }

  setMode(mode: ControlModeName): void {
    const s = this.status();
    if (s === null || s.mode === mode) return;
    this.save({ ...settingsOf(s), mode });
  }

  save(update: ControlUpdate): void {
    if (this.saving() || !this.allowed()) return;
    this.saving.set(true);
    this.error.set(null);
    this.http().put<unknown>(this.url(), update).subscribe({
      next: (raw) => {
        const s = toControlStatus(raw);
        if (s) this.status.set(s);
        this.saving.set(false);
      },
      error: (e: unknown) => {
        this.saving.set(false);
        const body = e instanceof HttpErrorResponse ? (e.error as { message?: unknown } | null) : null;
        this.error.set(typeof body?.message === 'string' ? body.message : 'Could not save. Try again.');
      },
    });
  }

  /** Clears the "new" badge once the manager has looked at the list. */
  markSeen(): void {
    const s = this.status();
    if (s === null || s.unseenActions === 0) return;
    this.http().post<void>(this.url('/seen'), null).subscribe({
      next: () =>
        this.status.update((x) =>
          x === null ? x : { ...x, unseenActions: 0, recent: x.recent.map((a) => ({ ...a, seen: true })) },
        ),
      error: () => undefined,
    });
  }
}
