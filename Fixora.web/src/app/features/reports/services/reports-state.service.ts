import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { finalize } from 'rxjs';
import type { Subscription } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';
import { ApiError } from '../../../core/models/api-error.model';
import { MANAGER_PORTAL_ROLES } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import type { WeeklyMetrics } from '../models/report.model';
import { ReportsApiService } from './reports-api.service';

export type ReportsLoadError = 'failed' | 'restricted';

/** Route-scoped, session-bound reports state. */
@Injectable()
export class ReportsStateService implements OnDestroy {
  private readonly api = inject(ReportsApiService);
  private readonly sessionService = inject(SessionService);

  private boundSession: AuthSession | null = this.sessionService.isAuthenticated()
    ? this.sessionService.session()
    : null;
  private epoch = 0;
  private seq = 0;
  private sub: Subscription | null = null;
  private destroyed = false;

  readonly metrics = signal<WeeklyMetrics | null>(null);
  readonly loading = signal(false);
  readonly error = signal<ReportsLoadError | null>(null);

  constructor() {
    effect(() => {
      const session = this.sessionService.session();
      untracked(() => {
        if (this.boundSession === null) {
          if (session !== null && this.sessionService.isAuthenticated()) {
            this.boundSession = session;
          }
          return;
        }
        if (!this.isSessionValid()) {
          this.reset();
        }
      });
    });
  }

  isSessionValid(): boolean {
    return (
      !this.destroyed &&
      this.boundSession !== null &&
      this.sessionService.isAuthenticated() &&
      this.sessionService.session() === this.boundSession &&
      this.sessionService.hasAnyRole(MANAGER_PORTAL_ROLES)
    );
  }

  reset(): void {
    this.epoch += 1;
    this.seq += 1;
    this.sub?.unsubscribe();
    this.sub = null;
    this.boundSession = null;
    this.metrics.set(null);
    this.loading.set(false);
    this.error.set(null);
  }

  ngOnDestroy(): void {
    this.reset();
    this.destroyed = true;
  }

  load(): void {
    if (!this.isSessionValid()) {
      this.reset();
      return;
    }
    const epoch = this.epoch;
    const seq = ++this.seq;
    this.sub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.sub = this.api
      .getMetrics()
      .pipe(
        finalize(() => {
          if (seq === this.seq && epoch === this.epoch) {
            this.loading.set(false);
          }
        }),
      )
      .subscribe({
        next: (metrics) => {
          if (epoch !== this.epoch || seq !== this.seq || !this.isSessionValid()) {
            return;
          }
          this.metrics.set(metrics);
        },
        error: (error: unknown) => {
          if (epoch !== this.epoch || seq !== this.seq || !this.isSessionValid()) {
            return;
          }
          this.metrics.set(null);
          this.error.set(
            error instanceof ApiError && error.status === 403 ? 'restricted' : 'failed',
          );
        },
      });
  }
}
