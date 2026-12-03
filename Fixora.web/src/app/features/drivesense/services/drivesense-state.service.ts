import {
  DestroyRef,
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Subject, takeUntil } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';
import { MANAGER_PORTAL_ROLES } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';

import type {
  AggregateAnalyticsUnavailable,
  DriveSenseErrorResolution,
  LevelFilter,
  RoadStressCell,
  RoadStressWindow,
} from '../models/drivesense.model';
import { resolveDriveSenseError } from '../utils/drivesense-error.mapper';
import { projectRoadStress } from '../utils/road-stress.util';
import type { RoadStressView } from '../utils/road-stress.util';
import { DriveSenseApiService } from './drivesense-api.service';

type LoadPhase = 'idle' | 'loading' | 'ready' | 'error';

const DEFAULT_WINDOW: RoadStressWindow = 30;
const DEFAULT_LEVEL: LevelFilter = 'all';

const SIGNED_OUT_ERROR: DriveSenseErrorResolution = {
  kind: 'unauthorized',
  message: 'Your session is no longer authorized. Please sign in again.',
  requiresSignIn: true,
};

const FORBIDDEN_ERROR: DriveSenseErrorResolution = {
  kind: 'forbidden',
  message: 'You do not have permission to view DriveSense analytics.',
  requiresSignIn: false,
};

const SCORE_WEAR_UNAVAILABLE: AggregateAnalyticsUnavailable = {
  title: 'Aggregated fleet score and wear charts are unavailable',
  summary:
    'The manager API does not currently expose a privacy-safe fleet aggregate endpoint for DriveSense scores, rough-road share, pothole totals, or wear flags. Individual vehicle hints are not retrieved to avoid exposing per-vehicle telemetry or incomplete workshop job-list approximations.',
  backendDependency:
    'Required backend support: an aggregated manager endpoint under api/v1/manager/drivesense/ (currently only GET api/v1/manager/drivesense/road-stress is available).',
};

/**
 * Route-scoped aggregate DriveSense state.
 *
 * Enforces session/account/role isolation, cancels in-flight requests on
 * logout or account switch, and rejects stale async responses.
 */
@Injectable()
export class DriveSenseStateService {
  private readonly api = inject(DriveSenseApiService);
  private readonly session = inject(SessionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly mapCancel = new Subject<void>();

  private mapGeneration = 0;
  private activeLoadRequested = false;
  private activeSessionKey: string | null;

  readonly aggregateUnavailable: AggregateAnalyticsUnavailable =
    SCORE_WEAR_UNAVAILABLE;

  readonly mapPhase = signal<LoadPhase>('idle');
  readonly mapError = signal<DriveSenseErrorResolution | null>(null);
  readonly cells = signal<readonly RoadStressCell[]>([]);
  readonly levelFilter = signal<LevelFilter>(DEFAULT_LEVEL);
  readonly window = signal<RoadStressWindow>(DEFAULT_WINDOW);

  readonly roadStress: ReturnType<typeof computed<RoadStressView>> = computed(
    () => projectRoadStress(this.cells(), this.levelFilter()),
  );

  constructor() {
    this.activeSessionKey = this.currentSessionFingerprint();

    effect(() => {
      const next = this.session.session();
      untracked(() => this.handleSessionTransition(next));
    });

    this.destroyRef.onDestroy(() => {
      this.mapCancel.next();
      this.mapCancel.complete();
    });
  }

  load(): void {
    this.activeLoadRequested = true;
    this.loadMap();
  }

  reloadMap(): void {
    this.activeLoadRequested = true;
    this.loadMap();
  }

  setLevelFilter(value: LevelFilter): void {
    this.levelFilter.set(value);
  }

  setWindow(value: RoadStressWindow): void {
    if (this.window() === value) {
      return;
    }

    this.window.set(value);
    this.activeLoadRequested = true;
    this.loadMap();
  }

  private loadMap(): void {
    const generation = ++this.mapGeneration;
    this.mapCancel.next();

    if (!this.session.isAuthenticated()) {
      this.cells.set([]);
      this.mapError.set(SIGNED_OUT_ERROR);
      this.mapPhase.set('error');
      return;
    }

    if (!this.session.hasAnyRole(MANAGER_PORTAL_ROLES)) {
      this.cells.set([]);
      this.mapError.set(FORBIDDEN_ERROR);
      this.mapPhase.set('error');
      return;
    }

    const requestFingerprint = this.currentSessionFingerprint();
    this.activeSessionKey = requestFingerprint;
    const days = this.window();
    this.mapPhase.set('loading');
    this.mapError.set(null);

    this.api
      .getRoadStress(days)
      .pipe(
        takeUntil(this.mapCancel),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: cells => {
          if (
            generation !== this.mapGeneration ||
            !this.isSameAuthorizedSession(requestFingerprint)
          ) {
            return;
          }

          this.cells.set(cells);
          this.mapPhase.set('ready');
        },
        error: (error: unknown) => {
          if (
            generation !== this.mapGeneration ||
            !this.isSameAuthorizedSession(requestFingerprint)
          ) {
            return;
          }

          this.cells.set([]);
          this.mapError.set(resolveDriveSenseError(error));
          this.mapPhase.set('error');
        },
      });
  }

  private handleSessionTransition(next: AuthSession | null): void {
    const nextKey =
      next && this.session.isAuthenticated()
        ? sessionFingerprint(next)
        : null;

    if (nextKey === this.activeSessionKey) {
      return;
    }

    this.activeSessionKey = nextKey;
    this.resetStateForSessionChange();

    if (!nextKey) {
      if (this.activeLoadRequested) {
        this.mapError.set(SIGNED_OUT_ERROR);
        this.mapPhase.set('error');
      }
      return;
    }

    if (this.activeLoadRequested) {
      this.loadMap();
    }
  }

  private resetStateForSessionChange(): void {
    this.mapGeneration += 1;
    this.mapCancel.next();
    this.cells.set([]);
    this.levelFilter.set(DEFAULT_LEVEL);
    this.window.set(DEFAULT_WINDOW);
    this.mapError.set(null);
    this.mapPhase.set('idle');
  }

  private currentSessionFingerprint(): string | null {
    if (!this.session.isAuthenticated()) {
      return null;
    }

    return sessionFingerprint(this.session.session());
  }

  private isSameAuthorizedSession(expectedFingerprint: string | null): boolean {
    if (!expectedFingerprint) {
      return false;
    }

    return (
      this.currentSessionFingerprint() === expectedFingerprint &&
      this.session.hasAnyRole(MANAGER_PORTAL_ROLES)
    );
  }
}

function sessionFingerprint(session: AuthSession | null): string | null {
  if (!session) {
    return null;
  }

  const roles = [...session.user.roles].sort().join(',');
  return `${session.user.id}|${session.user.email}|${roles}|${session.accessToken}`;
}
