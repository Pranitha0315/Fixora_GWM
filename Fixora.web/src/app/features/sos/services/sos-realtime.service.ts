import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
  untracked,
} from '@angular/core';
import type { EffectRef, OnDestroy, Signal } from '@angular/core';

import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import type { IRetryPolicy, RetryContext } from '@microsoft/signalr';

import { Subject } from 'rxjs';
import type { Observable } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';
import { ApiUrlService } from '../../../core/config/api-url.service';
import { MANAGER_PORTAL_ROLES } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import {
  WORKSHOP_REALTIME_HUB_PATH,
  WORKSHOP_REALTIME_RECONNECT_DELAYS_MS,
} from '../../job-cards/models/workshop-realtime-contract.model';
import type {
  WorkshopHubConnection,
  WorkshopHubConnectionConfig,
  WorkshopHubConnectionFactory,
  WorkshopRealtimeConnectionStatus,
  WorkshopRealtimeFailure,
} from '../../job-cards/models/workshop-realtime-contract.model';
import { validateSosResponse } from '../utils/sos-response.validator';

/** Backend event name (`RealtimeEvents.SosUpdated`). */
export const SOS_REALTIME_EVENT = 'sos.updated';

const MAX_TIMER_DELAY_MS = 2_147_483_647;

/** Invalidation-only signal; never carries the SOS payload. */
export interface SosRealtimeInvalidation {
  readonly sosId: string;
  readonly receivedAtMs: number;
}

export interface SosRealtimeConnectedEvent {
  readonly reason: 'initial' | 'reconnected';
  readonly atMs: number;
}

export type SosRealtimeConnectionState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'unavailable';

/** Replaceable factory so tests never open a real connection. */
export const SOS_HUB_CONNECTION_FACTORY =
  new InjectionToken<WorkshopHubConnectionFactory>(
    'FIXORA_SOS_HUB_CONNECTION_FACTORY',
    { providedIn: 'root', factory: () => createSosSignalRConnection },
  );

function createSosSignalRConnection(
  config: WorkshopHubConnectionConfig,
): WorkshopHubConnection {
  return new HubConnectionBuilder()
    .withUrl(config.url, {
      accessTokenFactory: config.accessTokenFactory,
      withCredentials: false,
    })
    .withAutomaticReconnect(config.reconnectPolicy)
    // Logging stays off so tokens and SOS payloads are never written to the console.
    .configureLogging(LogLevel.None)
    .build();
}

function isAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const record = error as Record<string, unknown>;
  if (
    record['statusCode'] === 401 ||
    record['statusCode'] === 403 ||
    record['status'] === 401 ||
    record['status'] === 403
  ) {
    return true;
  }
  return (
    typeof record['message'] === 'string' &&
    /\b(401|403|unauthorized|forbidden)\b/i.test(record['message'])
  );
}

/**
 * Validates a raw `sos.updated` payload (a full `SosDto`) and returns only
 * its identifier. Malformed payloads return `null` and are dropped silently.
 */
export function classifySosRealtimePayload(payload: unknown): string | null {
  try {
    return validateSosResponse(payload).id;
  } catch {
    return null;
  }
}

/**
 * Route-scoped SignalR client for the SOS page (`sos.updated` only).
 *
 * The connection is opened while `/sos` is mounted and fully torn down when
 * the route is destroyed, so it never overlaps the `/job-cards` workspace
 * connection (separate lazy route injectors, never mounted together).
 * Mirrors the Day06 safeguards: strict generation guards, serialized
 * stop/start, dynamic token supply, no hub invocations, LogLevel.None,
 * invalidation-only output and teardown on logout, expiry, replacement or
 * access revocation.
 */
@Injectable()
export class SosRealtimeService implements OnDestroy {
  private readonly apiUrl = inject(ApiUrlService);
  private readonly sessionService = inject(SessionService);
  private readonly connectionFactory = inject(SOS_HUB_CONNECTION_FACTORY);

  private readonly statusSignal =
    signal<WorkshopRealtimeConnectionStatus>('disconnected');
  private readonly failureSignal = signal<WorkshopRealtimeFailure | null>(null);
  private readonly invalidations = new Subject<SosRealtimeInvalidation>();
  private readonly connectedEvents = new Subject<SosRealtimeConnectedEvent>();

  private connection: WorkshopHubConnection | null = null;
  private handler: ((...args: unknown[]) => void) | null = null;
  private boundSession: AuthSession | null = null;
  private generation = 0;
  private startPromise: Promise<void> | null = null;
  private pendingStartGeneration: number | null = null;
  private pendingStopPromise: Promise<void> = Promise.resolve();
  private activeStopCount = 0;
  private reconnecting = false;
  private destroyed = false;
  private expiryHandle: ReturnType<typeof setTimeout> | null = null;

  private readonly sessionWatcher: EffectRef = effect(() => {
    this.sessionService.session();
    untracked(() => {
      this.enforceSession();
    });
  });

  readonly status: Signal<WorkshopRealtimeConnectionStatus> =
    this.statusSignal.asReadonly();
  readonly failure: Signal<WorkshopRealtimeFailure | null> =
    this.failureSignal.asReadonly();
  readonly invalidated$: Observable<SosRealtimeInvalidation> =
    this.invalidations.asObservable();
  readonly connected$: Observable<SosRealtimeConnectedEvent> =
    this.connectedEvents.asObservable();

  /** Truthful presentation state derived only from the real connection status. */
  readonly connectionView = computed(() => {
    const status = this.statusSignal();
    const state: SosRealtimeConnectionState =
      status === 'failed' ? 'unavailable' : status;
    switch (state) {
      case 'connected':
        return {
          state,
          label: 'Live updates connected',
          description:
            'Changes are signalled in real time; the list is always re-read from the server.',
        } as const;
      case 'connecting':
        return {
          state,
          label: 'Connecting to live updates',
          description: 'Use Refresh to re-read the list at any time.',
        } as const;
      case 'reconnecting':
        return {
          state,
          label: 'Reconnecting to live updates',
          description:
            'Updates may be missed while offline; the list is re-read after reconnecting.',
        } as const;
      case 'unavailable':
        return {
          state,
          label: 'Live updates unavailable',
          description: 'Use Refresh to re-read the list manually.',
        } as const;
      default:
        return {
          state,
          label: 'Live updates off',
          description: 'Use Refresh to re-read the list manually.',
        } as const;
    }
  });

  start(): Promise<void> {
    if (this.destroyed) {
      return Promise.resolve();
    }

    if (this.connection !== null || this.pendingStartGeneration !== null) {
      if (!this.enforceSession()) {
        return Promise.resolve();
      }
      return this.startPromise ?? Promise.resolve();
    }

    const session = this.sessionService.session();
    if (
      session === null ||
      !this.sessionService.isAuthenticated() ||
      !this.hasManagerRole(session)
    ) {
      this.statusSignal.set('disconnected');
      this.failureSignal.set('session-unavailable');
      return Promise.resolve();
    }

    const url = this.resolveHubUrl();
    if (url === null) {
      this.statusSignal.set('failed');
      this.failureSignal.set('not-configured');
      return Promise.resolve();
    }

    const generation = ++this.generation;
    this.boundSession = session;
    this.reconnecting = false;
    this.pendingStartGeneration = generation;
    this.failureSignal.set(null);
    this.statusSignal.set('connecting');
    this.scheduleExpiryCheck(session);

    const launch = (): Promise<void> =>
      this.launchConnection(generation, session, url);
    const promise =
      this.activeStopCount > 0
        ? this.pendingStopPromise.then(launch)
        : launch();
    this.startPromise = promise;
    return promise;
  }

  /** Stops the connection and removes the handler. Idempotent. */
  stop(): void {
    this.teardown();
    this.statusSignal.set('disconnected');
    this.failureSignal.set(null);
  }

  /** Called by the page when HTTP reports revoked access (403). */
  revokeAccess(): void {
    this.teardownForAccessLoss('access-revoked');
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.sessionWatcher.destroy();
    this.teardown();
    this.statusSignal.set('disconnected');
    this.failureSignal.set(null);
    this.invalidations.complete();
    this.connectedEvents.complete();
  }

  private hasManagerRole(session: AuthSession): boolean {
    return (
      Array.isArray(session.user?.roles) &&
      session.user.roles.some((role) => MANAGER_PORTAL_ROLES.includes(role))
    );
  }

  private resolveHubUrl(): string | null {
    try {
      const resolved = new URL(this.apiUrl.resolve(WORKSHOP_REALTIME_HUB_PATH));
      return `${resolved.origin}/${WORKSHOP_REALTIME_HUB_PATH}`;
    } catch {
      return null;
    }
  }

  private launchConnection(
    generation: number,
    session: AuthSession,
    url: string,
  ): Promise<void> {
    if (
      this.destroyed ||
      generation !== this.generation ||
      this.pendingStartGeneration !== generation
    ) {
      return Promise.resolve();
    }

    if (
      this.sessionService.session() !== session ||
      !this.sessionService.isAuthenticated() ||
      !this.hasManagerRole(session)
    ) {
      this.teardownForAccessLoss('session-ended');
      return Promise.resolve();
    }

    let connection: WorkshopHubConnection;
    try {
      connection = this.connectionFactory({
        url,
        accessTokenFactory: () => this.tokenFor(generation),
        reconnectPolicy: this.createReconnectPolicy(generation),
      });
    } catch {
      this.generation += 1;
      this.clearExpiryCheck();
      this.boundSession = null;
      this.startPromise = null;
      this.pendingStartGeneration = null;
      this.statusSignal.set('failed');
      this.failureSignal.set('connect-failed');
      return Promise.resolve();
    }

    this.connection = connection;
    this.pendingStartGeneration = null;
    this.registerHandlers(connection, generation);

    let rawStart: Promise<void>;
    try {
      rawStart = Promise.resolve(connection.start());
    } catch (error: unknown) {
      this.onStartFailed(generation, connection, error);
      return Promise.resolve();
    }

    return rawStart.then(
      () => this.onStarted(generation, connection),
      (error: unknown) => this.onStartFailed(generation, connection, error),
    );
  }

  private isCurrent(
    generation: number,
    connection: WorkshopHubConnection,
  ): boolean {
    return (
      !this.destroyed &&
      generation === this.generation &&
      this.connection === connection
    );
  }

  private sessionStillAuthorized(): boolean {
    const bound = this.boundSession;
    return (
      bound !== null &&
      this.sessionService.session() === bound &&
      this.sessionService.isAuthenticated() &&
      this.hasManagerRole(bound)
    );
  }

  private tokenFor(generation: number): string {
    if (
      this.destroyed ||
      generation !== this.generation ||
      !this.sessionStillAuthorized()
    ) {
      return '';
    }
    return this.sessionService.getAccessToken() ?? '';
  }

  private createReconnectPolicy(generation: number): IRetryPolicy {
    return {
      nextRetryDelayInMilliseconds: (context: RetryContext): number | null => {
        if (
          this.destroyed ||
          generation !== this.generation ||
          !this.sessionStillAuthorized()
        ) {
          return null;
        }
        return (
          WORKSHOP_REALTIME_RECONNECT_DELAYS_MS[context.previousRetryCount] ??
          null
        );
      },
    };
  }

  private registerHandlers(
    connection: WorkshopHubConnection,
    generation: number,
  ): void {
    const handler = (...args: unknown[]): void => {
      if (!this.isCurrent(generation, connection) || !this.enforceSession()) {
        return;
      }
      // Payload is validated and immediately reduced to its identifier.
      const sosId = classifySosRealtimePayload(args[0]);
      if (sosId === null) {
        return;
      }
      this.invalidations.next({ sosId, receivedAtMs: Date.now() });
    };
    this.handler = handler;
    connection.on(SOS_REALTIME_EVENT, handler);

    connection.onreconnecting(() => {
      if (this.isCurrent(generation, connection) && this.enforceSession()) {
        this.reconnecting = true;
        this.statusSignal.set('reconnecting');
      }
    });

    connection.onreconnected(() => {
      if (!this.isCurrent(generation, connection) || !this.enforceSession()) {
        return;
      }
      this.reconnecting = false;
      this.failureSignal.set(null);
      this.statusSignal.set('connected');
      this.connectedEvents.next({ reason: 'reconnected', atMs: Date.now() });
    });

    connection.onclose((error?: Error) => {
      if (!this.isCurrent(generation, connection)) {
        return;
      }
      const wasReconnecting = this.reconnecting;
      const authFailed = isAuthError(error);
      this.teardown(true);
      this.statusSignal.set('failed');
      this.failureSignal.set(
        authFailed
          ? 'auth-failed'
          : wasReconnecting
            ? 'reconnect-exhausted'
            : 'connection-closed',
      );
    });
  }

  private onStarted(generation: number, connection: WorkshopHubConnection): void {
    if (!this.isCurrent(generation, connection)) {
      this.discard(connection);
      return;
    }
    if (!this.enforceSession()) {
      return;
    }
    this.startPromise = null;
    this.failureSignal.set(null);
    this.statusSignal.set('connected');
    this.connectedEvents.next({ reason: 'initial', atMs: Date.now() });
  }

  private onStartFailed(
    generation: number,
    connection: WorkshopHubConnection,
    error: unknown,
  ): void {
    if (!this.isCurrent(generation, connection)) {
      return;
    }
    const authFailed = isAuthError(error);
    this.teardown();
    this.statusSignal.set('failed');
    this.failureSignal.set(authFailed ? 'auth-failed' : 'connect-failed');
  }

  private enforceSession(): boolean {
    if (this.connection === null && this.pendingStartGeneration === null) {
      return true;
    }
    if (!this.destroyed && this.sessionStillAuthorized()) {
      return true;
    }
    this.teardownForAccessLoss('session-ended');
    return false;
  }

  private teardownForAccessLoss(reason: WorkshopRealtimeFailure): void {
    this.teardown();
    this.statusSignal.set('disconnected');
    this.failureSignal.set(reason);
  }

  private scheduleExpiryCheck(session: AuthSession): void {
    this.clearExpiryCheck();
    const remaining = Math.max(0, session.expiresAt - Date.now());
    this.expiryHandle = setTimeout(() => {
      this.expiryHandle = null;
      if (
        this.enforceSession() &&
        (this.connection !== null || this.pendingStartGeneration !== null)
      ) {
        this.scheduleExpiryCheck(session);
      }
    }, Math.min(remaining, MAX_TIMER_DELAY_MS));
  }

  private clearExpiryCheck(): void {
    if (this.expiryHandle !== null) {
      clearTimeout(this.expiryHandle);
      this.expiryHandle = null;
    }
  }

  private teardown(alreadyClosed = false): void {
    this.generation += 1;
    this.clearExpiryCheck();

    const connection = this.connection;
    this.connection = null;
    this.boundSession = null;
    this.startPromise = null;
    this.pendingStartGeneration = null;
    this.reconnecting = false;

    if (connection !== null) {
      if (this.handler !== null) {
        try {
          connection.off(SOS_REALTIME_EVENT, this.handler);
        } catch {
          // Best-effort; the generation guard blocks any residual callback.
        }
      }
      if (!alreadyClosed) {
        this.discard(connection);
      }
    }
    this.handler = null;
  }

  private discard(connection: WorkshopHubConnection): void {
    this.activeStopCount += 1;
    let rawStop: Promise<void>;
    try {
      rawStop = Promise.resolve(connection.stop());
    } catch {
      rawStop = Promise.resolve();
    }
    const onSettled = (): void => {
      this.activeStopCount = Math.max(0, this.activeStopCount - 1);
    };
    const tracked = rawStop.then(onSettled, onSettled);
    this.pendingStopPromise =
      this.activeStopCount > 1
        ? this.pendingStopPromise.then(
            () => tracked,
            () => tracked,
          )
        : tracked;
  }
}
