import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
  untracked,
} from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { finalize } from 'rxjs';
import type { Observable, Subscription } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';
import { ApiError } from '../../../core/models/api-error.model';
import { MANAGER_PORTAL_ROLES } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import type { MechanicRosterDto } from '../../bookings/models/booking-support.model';
import { BookingActionApiService } from '../../bookings/services/booking-action-api.service';
import { WORKSHOP_REALTIME_COALESCE_WINDOW_MS } from '../../job-cards/models/workshop-realtime-contract.model';
import {
  SOS_CATEGORY_LABELS,
  SOS_DISPATCH_BLOCKER_MESSAGE,
  SOS_DISPATCH_EXECUTION_ENABLED,
} from '../models/sos.model';
import type {
  SosActionKind,
  SosReconcileOutcome,
  SosRequest,
  SosStatus,
  SosView,
} from '../models/sos.model';
import {
  canAcknowledge,
  canDispatch,
  genericStatusTargets,
} from '../utils/sos-transitions';
import { SosApiService } from './sos-api.service';

/** Whether dispatch may actually be sent. Defaults to the restricted constant. */
export const SOS_DISPATCH_EXECUTION = new InjectionToken<boolean>(
  'FIXORA_SOS_DISPATCH_EXECUTION',
  { providedIn: 'root', factory: () => SOS_DISPATCH_EXECUTION_ENABLED },
);

export type SosLoadError = 'failed' | 'restricted';

export interface SosNotice {
  readonly tone: 'success' | 'error' | 'warning' | 'info';
  readonly message: string;
}

interface SosBeforeSnapshot {
  readonly status: SosStatus;
  readonly historyLength: number;
}

export interface SosUnknownOutcome {
  readonly sosId: string;
  readonly kind: SosActionKind;
  readonly target: SosStatus;
  readonly before: SosBeforeSnapshot;
  readonly checking: boolean;
}

export type SosMutationResult =
  | 'started'
  | 'blocked'
  | 'restricted'
  | 'invalid';

/** Definite HTTP rejections: the server refused before persisting. */
const DEFINITE_REJECTION_STATUSES = new Set([400, 401, 403, 404, 409, 422, 429]);

function describeRejection(error: ApiError): string {
  switch (error.status) {
    case 403:
      return 'You no longer have permission to manage SOS requests.';
    case 404:
      return 'That SOS request was not found.';
    case 409:
      return 'The SOS request changed and this action is no longer allowed. The list has been refreshed.';
    case 429:
      return 'Too many requests. Please wait before trying again.';
    case 401:
      return 'Your session is no longer valid.';
    default:
      return 'The server rejected this action. Nothing was changed.';
  }
}

export function categoryLabel(category: string): string {
  return SOS_CATEGORY_LABELS[category] ?? category;
}

/**
 * Route-scoped SOS board state (provided on the `/sos` route injector).
 *
 * Invariants: session-bound, single in-flight mutation, no optimistic
 * updates, no automatic retries, unknown outcomes are reconciled against
 * the authoritative list, stale responses are dropped, everything is
 * cleared on logout / replacement / revocation / destruction.
 */
@Injectable()
export class SosStateService implements OnDestroy {
  private readonly api = inject(SosApiService);
  private readonly bookingApi = inject(BookingActionApiService);
  private readonly sessionService = inject(SessionService);
  private readonly dispatchEnabled = inject(SOS_DISPATCH_EXECUTION);

  private boundSession: AuthSession | null = this.currentSession();
  private epoch = 0;
  private loadSeq = 0;
  private loadSub: Subscription | null = null;
  private rosterSub: Subscription | null = null;
  private mutationSub: Subscription | null = null;
  private reconcileSub: Subscription | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingRefresh = false;
  private destroyed = false;

  readonly view = signal<SosView>('open');
  readonly requests = signal<readonly SosRequest[]>([]);
  readonly loading = signal(false);
  readonly refreshing = signal(false);
  readonly loaded = signal(false);
  readonly loadError = signal<SosLoadError | null>(null);
  /** A background refresh failed; previously loaded data may be stale. */
  readonly stale = signal(false);
  readonly search = signal('');
  readonly statusFilter = signal<SosStatus | 'all'>('all');
  readonly selectedId = signal<string | null>(null);

  readonly roster = signal<readonly MechanicRosterDto[]>([]);
  readonly rosterLoading = signal(false);
  readonly rosterError = signal<string | null>(null);

  readonly mutation = signal<{ kind: SosActionKind; sosId: string } | null>(null);
  readonly notice = signal<SosNotice | null>(null);
  readonly unknownOutcome = signal<SosUnknownOutcome | null>(null);

  readonly dispatchRestricted = !this.dispatchEnabled;
  readonly dispatchBlocker = SOS_DISPATCH_BLOCKER_MESSAGE;

  readonly selected = computed(() => {
    const id = this.selectedId();
    return id === null
      ? null
      : (this.requests().find((item) => item.id === id) ?? null);
  });

  readonly filtered = computed(() => {
    const status = this.statusFilter();
    const term = this.search().trim().toLowerCase();
    return this.requests().filter((item) => {
      if (status !== 'all' && item.status !== status) {
        return false;
      }
      if (term.length === 0) {
        return true;
      }
      return [
        item.customerName,
        item.customerPhone,
        item.vehicleLabel ?? '',
        categoryLabel(item.category),
        item.status,
        item.note ?? '',
        item.id,
      ].some((value) => value.toLowerCase().includes(term));
    });
  });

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

  private currentSession(): AuthSession | null {
    return this.sessionService.isAuthenticated()
      ? this.sessionService.session()
      : null;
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

  /** Clears every loaded record and cancels everything in flight. */
  reset(): void {
    this.epoch += 1;
    this.loadSeq += 1;
    this.cancelAll();
    this.boundSession = null;
    this.pendingRefresh = false;
    this.requests.set([]);
    this.loading.set(false);
    this.refreshing.set(false);
    this.loaded.set(false);
    this.loadError.set(null);
    this.stale.set(false);
    this.search.set('');
    this.statusFilter.set('all');
    this.selectedId.set(null);
    this.roster.set([]);
    this.rosterLoading.set(false);
    this.rosterError.set(null);
    this.mutation.set(null);
    this.notice.set(null);
    this.unknownOutcome.set(null);
  }

  ngOnDestroy(): void {
    this.reset();
    this.destroyed = true;
  }

  private cancelAll(): void {
    this.loadSub?.unsubscribe();
    this.rosterSub?.unsubscribe();
    this.mutationSub?.unsubscribe();
    this.reconcileSub?.unsubscribe();
    this.loadSub = null;
    this.rosterSub = null;
    this.mutationSub = null;
    this.reconcileSub = null;
    if (this.refreshTimer !== null) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private isStale(epoch: number): boolean {
    return epoch !== this.epoch || !this.isSessionValid();
  }

  private handleHttpFailure(error: unknown): void {
    if (error instanceof ApiError && error.status === 403) {
      this.loadError.set('restricted');
    }
  }

  // ---------------------------------------------------------------- reads

  setView(view: SosView): void {
    if (view === this.view()) {
      return;
    }
    this.view.set(view);
    this.requests.set([]);
    this.loaded.set(false);
    this.selectedId.set(null);
    this.load();
  }

  /** Loads the current view. `silent` keeps existing data visible. */
  load(silent = false): void {
    if (!this.isSessionValid()) {
      this.reset();
      return;
    }

    const epoch = this.epoch;
    const seq = ++this.loadSeq;
    this.loadSub?.unsubscribe();
    this.pendingRefresh = false;

    if (silent && this.loaded()) {
      this.refreshing.set(true);
    } else {
      this.loading.set(true);
    }
    this.loadError.set(null);

    this.loadSub = this.api
      .getRequests(this.view() === 'open')
      .pipe(
        finalize(() => {
          if (seq === this.loadSeq && epoch === this.epoch) {
            this.loading.set(false);
            this.refreshing.set(false);
            this.flushPending();
          }
        }),
      )
      .subscribe({
        next: (items) => {
          if (this.isStale(epoch) || seq !== this.loadSeq) {
            return;
          }
          this.requests.set(items);
          this.loaded.set(true);
          this.stale.set(false);
          this.loadError.set(null);
        },
        error: (error: unknown) => {
          if (this.isStale(epoch) || seq !== this.loadSeq) {
            return;
          }
          if (error instanceof ApiError && error.status === 403) {
            this.requests.set([]);
            this.loaded.set(false);
            this.loadError.set('restricted');
            return;
          }
          if (silent && this.loaded()) {
            this.stale.set(true);
          } else {
            this.loadError.set('failed');
          }
        },
      });
  }

  refresh(): void {
    this.load(this.loaded());
  }

  /** Realtime / reconnect invalidation: coalesced, never mutates state itself. */
  invalidate(): void {
    if (!this.isSessionValid() || (!this.loaded() && !this.loading())) {
      return;
    }
    if (this.loading() || this.refreshing() || this.mutation() !== null) {
      this.pendingRefresh = true;
      return;
    }
    this.scheduleRefresh();
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) {
      return;
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (!this.isSessionValid()) {
        return;
      }
      if (this.loading() || this.refreshing() || this.mutation() !== null) {
        this.pendingRefresh = true;
        return;
      }
      this.load(true);
    }, WORKSHOP_REALTIME_COALESCE_WINDOW_MS);
  }

  private flushPending(): void {
    if (this.pendingRefresh && this.mutation() === null) {
      this.pendingRefresh = false;
      this.scheduleRefresh();
    }
  }

  loadRoster(): void {
    if (!this.isSessionValid() || this.rosterLoading()) {
      return;
    }
    const epoch = this.epoch;
    this.rosterLoading.set(true);
    this.rosterError.set(null);
    this.rosterSub?.unsubscribe();
    this.rosterSub = this.bookingApi.getMechanics().subscribe({
      next: (list) => {
        if (this.isStale(epoch)) {
          return;
        }
        this.roster.set(list);
        this.rosterLoading.set(false);
      },
      error: () => {
        if (this.isStale(epoch)) {
          return;
        }
        this.rosterError.set('The mechanic directory could not be loaded.');
        this.rosterLoading.set(false);
      },
    });
  }

  // ------------------------------------------------------------ selection

  select(id: string | null): void {
    this.selectedId.set(id);
  }

  // ------------------------------------------------------------ mutations

  private canMutate(sosId: string): SosRequest | null {
    if (!this.isSessionValid()) {
      this.reset();
      return null;
    }
    if (this.mutation() !== null || this.unknownOutcome() !== null) {
      return null;
    }
    return this.requests().find((item) => item.id === sosId) ?? null;
  }

  acknowledge(sosId: string, note: string | null): SosMutationResult {
    const item = this.canMutate(sosId);
    if (item === null) {
      return 'blocked';
    }
    if (!canAcknowledge(item.status)) {
      return 'invalid';
    }
    return this.execute('acknowledge', item, 'Acknowledged', () =>
      this.api.acknowledge(sosId, note),
    );
  }

  updateStatus(
    sosId: string,
    status: SosStatus,
    note: string | null,
  ): SosMutationResult {
    const item = this.canMutate(sosId);
    if (item === null) {
      return 'blocked';
    }
    if (!genericStatusTargets(item.status).includes(status)) {
      return 'invalid';
    }
    return this.execute('status', item, status, () =>
      this.api.updateStatus(sosId, status, note),
    );
  }

  dispatch(
    sosId: string,
    mechanicId: string,
    note: string | null,
  ): SosMutationResult {
    if (!this.dispatchEnabled) {
      this.notice.set({ tone: 'warning', message: SOS_DISPATCH_BLOCKER_MESSAGE });
      return 'restricted';
    }
    const item = this.canMutate(sosId);
    if (item === null) {
      return 'blocked';
    }
    if (
      !canDispatch(item.status) ||
      !this.roster().some((m) => m.id === mechanicId)
    ) {
      return 'invalid';
    }
    return this.execute('dispatch', item, 'Dispatched', () =>
      this.api.dispatch(sosId, mechanicId, note),
    );
  }

  private execute(
    kind: SosActionKind,
    item: SosRequest,
    target: SosStatus,
    request: () => Observable<SosRequest>,
  ): SosMutationResult {
    const epoch = this.epoch;
    const before: SosBeforeSnapshot = {
      status: item.status,
      historyLength: item.history.length,
    };
    this.mutation.set({ kind, sosId: item.id });
    this.notice.set(null);

    this.mutationSub = request().subscribe({
      next: (response) => {
        if (this.isStale(epoch)) {
          return;
        }
        this.mutation.set(null);
        this.mutationSub = null;
        // The mutation response is the server's own answer; it is only applied
        // after validation and identity checks, never optimistically.
        this.requests.update((items) =>
          items.map((existing) =>
            existing.id === response.id ? response : existing,
          ),
        );
        this.notice.set({
          tone: 'success',
          message: 'The server confirmed the change.',
        });
        this.load(true);
      },
      error: (error: unknown) => {
        if (this.isStale(epoch)) {
          return;
        }
        this.mutation.set(null);
        this.mutationSub = null;

        if (
          error instanceof ApiError &&
          DEFINITE_REJECTION_STATUSES.has(error.status)
        ) {
          this.handleHttpFailure(error);
          this.notice.set({ tone: 'error', message: describeRejection(error) });
          this.load(true);
          return;
        }

        // Network failure, server error or invalid response: the change may
        // already be saved (the backend saves before notifying). Never assume.
        this.unknownOutcome.set({
          sosId: item.id,
          kind,
          target,
          before,
          checking: false,
        });
        this.notice.set({
          tone: 'warning',
          message:
            'The outcome of this action is unknown. Checking the server record — do not repeat the action yet.',
        });
        this.checkUnknownOutcome();
      },
    });
    return 'started';
  }

  /** Re-reads the authoritative recent list to settle an unknown outcome. */
  checkUnknownOutcome(): void {
    const unknown = this.unknownOutcome();
    if (unknown === null || unknown.checking || !this.isSessionValid()) {
      return;
    }
    const epoch = this.epoch;
    this.unknownOutcome.set({ ...unknown, checking: true });

    this.reconcileSub?.unsubscribe();
    this.reconcileSub = this.api.getRequests(false).subscribe({
      next: (items) => {
        if (this.isStale(epoch) || this.unknownOutcome() === null) {
          return;
        }
        const found = items.find((item) => item.id === unknown.sosId);
        const outcome = evaluateOutcome(unknown, found);
        if (outcome === 'unknown') {
          this.unknownOutcome.set({ ...unknown, checking: false });
          this.notice.set({
            tone: 'warning',
            message:
              'The record could not be found in the latest 100 requests, so the outcome is still unknown. Verify with the garage team before repeating the action.',
          });
          return;
        }
        this.unknownOutcome.set(null);
        this.notice.set(noticeForOutcome(outcome));
        if (this.view() === 'recent') {
          this.requests.set(items);
          this.loaded.set(true);
        } else {
          this.load(true);
        }
      },
      error: () => {
        if (this.isStale(epoch)) {
          return;
        }
        this.unknownOutcome.set({ ...unknown, checking: false });
        this.notice.set({
          tone: 'warning',
          message:
            'The outcome is still unknown because the server record could not be read. Try checking again.',
        });
      },
    });
  }

  /** Lets the manager leave the unknown state after verifying elsewhere. */
  dismissUnknownOutcome(): void {
    this.reconcileSub?.unsubscribe();
    this.reconcileSub = null;
    this.unknownOutcome.set(null);
    this.notice.set(null);
    this.load(true);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }
}

export function evaluateOutcome(
  unknown: Pick<SosUnknownOutcome, 'target' | 'before'>,
  found: SosRequest | undefined,
): SosReconcileOutcome {
  if (found === undefined) {
    return 'unknown';
  }
  if (found.history.length > unknown.before.historyLength) {
    const added = found.history.slice(unknown.before.historyLength);
    return added.some((entry) => entry.status === unknown.target)
      ? 'applied'
      : 'changed-elsewhere';
  }
  return found.status === unknown.before.status
    ? 'not-applied'
    : 'changed-elsewhere';
}

function noticeForOutcome(outcome: SosReconcileOutcome): SosNotice {
  switch (outcome) {
    case 'applied':
      return {
        tone: 'success',
        message: 'The server record shows the change was applied.',
      };
    case 'not-applied':
      return {
        tone: 'info',
        message:
          'The server record shows no change, so the action was not applied. You may try again.',
      };
    default:
      return {
        tone: 'warning',
        message:
          'The server record was changed by another action. Review the timeline before continuing.',
      };
  }
}
