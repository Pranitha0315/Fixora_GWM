import { effect, inject, Injectable, InjectionToken, Injector, signal, untracked } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import type { Subscription } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';
import { ApiUrlService } from '../../../core/config/api-url.service';
import { MANAGER_PORTAL_ROLES } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import { ToastService } from '../../../shared/services/toast.service';
import { notificationLink } from '../utils/notification-link';
import {
  WORKSHOP_REALTIME_COALESCE_WINDOW_MS,
  WORKSHOP_REALTIME_HUB_PATH,
  WORKSHOP_REALTIME_RECONNECT_DELAYS_MS,
} from '../../job-cards/models/workshop-realtime-contract.model';
import type {
  WorkshopHubConnection,
  WorkshopHubConnectionConfig,
  WorkshopHubConnectionFactory,
} from '../../job-cards/models/workshop-realtime-contract.model';
import { INBOX_PAGE_SIZE, NOTIFICATION_REALTIME_EVENT } from '../models/notification.model';
import type { InboxNotification } from '../models/notification.model';
import { validateNotification } from '../utils/notification.validator';
import { NotificationsApiService } from './notifications-api.service';

export type InboxRealtimeStatus = 'off' | 'connecting' | 'connected' | 'reconnecting' | 'unavailable';
export type InboxError = 'load-failed' | 'action-failed' | null;

/** Replaceable factory: tests never open a real connection. */
export const NOTIFICATION_HUB_CONNECTION_FACTORY = new InjectionToken<WorkshopHubConnectionFactory>(
  'FIXORA_NOTIFICATION_HUB_CONNECTION_FACTORY',
  { providedIn: 'root', factory: () => createNotificationConnection },
);

function createNotificationConnection(config: WorkshopHubConnectionConfig): WorkshopHubConnection {
  return new HubConnectionBuilder()
    .withUrl(config.url, { accessTokenFactory: config.accessTokenFactory, withCredentials: false })
    .withAutomaticReconnect(config.reconnectPolicy)
    // Logging stays off so tokens and notification payloads never reach the console.
    .configureLogging(LogLevel.None)
    .build();
}

const MAX_SEEN_IDS = 500;

/**
 * Session-bound manager notification inbox (RT-04): authoritative REST list and
 * unread count, plus the existing hub `notification` event as a trigger and
 * source of toasts. The persistent inbox lives on the backend; nothing is stored
 * in the browser. Mutations are single, user-initiated and never retried.
 *
 * One hub connection is owned here for the shell session and subscribes only to
 * `notification`; the route-scoped Job Cards and SOS connections keep their own
 * invalidation events (documented in the RT-04 report).
 */
@Injectable({ providedIn: 'root' })
export class NotificationInboxService implements OnDestroy {
  private readonly injector = inject(Injector);
  private readonly sessionService = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly factory = inject(NOTIFICATION_HUB_CONNECTION_FACTORY);

  readonly items = signal<readonly InboxNotification[]>([]);
  /** `null` means unknown (unavailable); never guessed from the loaded page. */
  readonly unreadCount = signal<number | null>(null);
  readonly loading = signal(false);
  readonly error = signal<InboxError>(null);
  readonly busy = signal(false);
  readonly realtime = signal<InboxRealtimeStatus>('off');
  readonly lastLoaded = signal<Date | null>(null);

  private bound: AuthSession | null = null;
  private epoch = 0;
  private loadSeq = 0;
  private snapshotReady = false;
  private connection: WorkshopHubConnection | null = null;
  private handler: ((...args: unknown[]) => void) | null = null;
  private seen = new Set<string>();
  private countTimer: ReturnType<typeof setTimeout> | null = null;
  private subs: Subscription[] = [];
  private destroyed = false;

  constructor() {
    effect(() => {
      const session = this.sessionService.session();
      untracked(() => {
        if (this.bound !== null && (session !== this.bound || !this.sessionService.isAuthenticated())) {
          this.stop();
        }
      });
    });
  }

  private api(): NotificationsApiService {
    return this.injector.get(NotificationsApiService);
  }

  private valid(epoch: number): boolean {
    return (
      !this.destroyed &&
      epoch === this.epoch &&
      this.bound !== null &&
      this.sessionService.session() === this.bound &&
      this.sessionService.isAuthenticated() &&
      this.sessionService.hasAnyRole(MANAGER_PORTAL_ROLES)
    );
  }

  /** Idempotent: starts once per session. */
  start(): void {
    if (this.destroyed || this.bound !== null) return;
    const session = this.sessionService.session();
    if (session === null || !this.sessionService.isAuthenticated() || !this.sessionService.hasAnyRole(MANAGER_PORTAL_ROLES)) {
      return;
    }
    this.bound = session;
    const epoch = ++this.epoch;
    this.snapshotReady = false;
    this.refresh();
    this.connect(epoch);
  }

  /** Clears every item, timer and subscription (logout, expiry, session switch). */
  stop(): void {
    this.epoch += 1;
    this.loadSeq += 1;
    this.bound = null;
    this.snapshotReady = false;
    this.clearCountTimer();
    for (const s of this.subs) s.unsubscribe();
    this.subs = [];
    this.disconnect();
    this.seen = new Set();
    this.items.set([]);
    this.unreadCount.set(null);
    this.loading.set(false);
    this.busy.set(false);
    this.error.set(null);
    this.lastLoaded.set(null);
    this.realtime.set('off');
  }

  ngOnDestroy(): void {
    this.stop();
    this.destroyed = true;
  }

  /** Re-reads the authoritative list and unread count. Latest response wins. */
  refresh(): void {
    if (this.bound === null) return;
    const epoch = this.epoch;
    const seq = ++this.loadSeq;
    this.loading.set(true);
    this.subs.push(
      this.api().list().subscribe({
        next: (rows) => {
          if (!this.valid(epoch) || seq !== this.loadSeq) return;
          this.items.set(rows);
          for (const r of rows) this.remember(r.id);
          this.snapshotReady = true;
          this.loading.set(false);
          this.error.set(null);
          this.lastLoaded.set(new Date());
        },
        error: () => {
          if (!this.valid(epoch) || seq !== this.loadSeq) return;
          this.loading.set(false);
          this.error.set('load-failed');
        },
      }),
    );
    this.refreshCount(epoch);
  }

  private refreshCount(epoch: number): void {
    this.subs.push(
      this.api().unreadCount().subscribe({
        next: (count) => {
          if (this.valid(epoch)) this.unreadCount.set(count);
        },
        error: () => {
          if (this.valid(epoch)) this.unreadCount.set(null);
        },
      }),
    );
  }

  markRead(id: string): void {
    if (this.bound === null || this.busy()) return;
    const epoch = this.epoch;
    this.busy.set(true);
    this.error.set(null);
    this.subs.push(
      this.api().markRead(id).subscribe({
        next: () => {
          if (!this.valid(epoch)) return;
          this.items.update((rows) => rows.map((r) => (r.id === id ? { ...r, read: true } : r)));
          this.busy.set(false);
          this.refreshCount(epoch);
        },
        error: () => {
          if (!this.valid(epoch)) return;
          this.busy.set(false);
          this.error.set('action-failed');
        },
      }),
    );
  }

  markAllRead(): void {
    if (this.bound === null || this.busy()) return;
    const epoch = this.epoch;
    this.busy.set(true);
    this.error.set(null);
    this.subs.push(
      this.api().markAllRead().subscribe({
        next: () => {
          if (!this.valid(epoch)) return;
          this.items.update((rows) => rows.map((r) => ({ ...r, read: true })));
          this.busy.set(false);
          this.refreshCount(epoch);
        },
        error: () => {
          if (!this.valid(epoch)) return;
          this.busy.set(false);
          this.error.set('action-failed');
        },
      }),
    );
  }

  // ----------------------------------------------------------------- realtime

  private remember(id: string): boolean {
    if (this.seen.has(id)) return false;
    if (this.seen.size >= MAX_SEEN_IDS) this.seen = new Set([...this.seen].slice(-MAX_SEEN_IDS / 2));
    this.seen.add(id);
    return true;
  }

  private onNotification(epoch: number, raw: unknown): void {
    if (!this.valid(epoch)) return;
    let n: InboxNotification;
    try {
      n = validateNotification(raw);
    } catch {
      return; // malformed payloads are dropped silently
    }
    // Initial snapshot not loaded yet: the list read will include it; never toast it.
    if (!this.snapshotReady) return;
    if (!this.remember(n.id)) return; // duplicate event
    this.items.update((rows) => [n, ...rows.filter((r) => r.id !== n.id)].slice(0, INBOX_PAGE_SIZE));
    if (!n.read) {
      // Title only (the body can hold customer details); the link opens the booking / job it is about.
      this.toast.show({ tone: 'info', title: n.title, duration: 8000, link: notificationLink(n) });
    }
    this.scheduleCount(epoch);
  }

  private scheduleCount(epoch: number): void {
    if (this.countTimer !== null) return;
    this.countTimer = setTimeout(() => {
      this.countTimer = null;
      if (this.valid(epoch)) this.refreshCount(epoch);
    }, WORKSHOP_REALTIME_COALESCE_WINDOW_MS);
  }

  private clearCountTimer(): void {
    if (this.countTimer !== null) {
      clearTimeout(this.countTimer);
      this.countTimer = null;
    }
  }

  private resolveHubUrl(): string | null {
    try {
      const resolved = new URL(this.injector.get(ApiUrlService).resolve(WORKSHOP_REALTIME_HUB_PATH));
      return `${resolved.origin}/${WORKSHOP_REALTIME_HUB_PATH}`;
    } catch {
      return null;
    }
  }

  private connect(epoch: number): void {
    const url = this.resolveHubUrl();
    if (url === null) {
      this.realtime.set('unavailable');
      return;
    }
    let connection: WorkshopHubConnection;
    try {
      connection = this.factory({
        url,
        accessTokenFactory: () => (this.valid(epoch) ? (this.sessionService.getAccessToken() ?? '') : ''),
        reconnectPolicy: {
          nextRetryDelayInMilliseconds: (ctx) =>
            this.valid(epoch) ? (WORKSHOP_REALTIME_RECONNECT_DELAYS_MS[ctx.previousRetryCount] ?? null) : null,
        },
      });
    } catch {
      this.realtime.set('unavailable');
      return;
    }
    this.connection = connection;
    const handler = (...args: unknown[]): void => this.onNotification(epoch, args[0]);
    this.handler = handler;
    connection.on(NOTIFICATION_REALTIME_EVENT, handler);
    connection.onreconnecting(() => {
      if (this.valid(epoch)) this.realtime.set('reconnecting');
    });
    connection.onreconnected(() => {
      if (!this.valid(epoch)) return;
      this.realtime.set('connected');
      this.refresh(); // authoritative catch-up; refresh never toasts
    });
    connection.onclose(() => {
      if (this.valid(epoch) && this.connection === connection) this.realtime.set('unavailable');
    });
    this.realtime.set('connecting');
    Promise.resolve(connection.start()).then(
      () => {
        if (this.valid(epoch) && this.connection === connection) this.realtime.set('connected');
      },
      () => {
        if (this.valid(epoch) && this.connection === connection) this.realtime.set('unavailable');
      },
    );
  }

  private disconnect(): void {
    const connection = this.connection;
    const handler = this.handler;
    this.connection = null;
    this.handler = null;
    if (connection === null) return;
    try {
      if (handler) connection.off(NOTIFICATION_REALTIME_EVENT, handler);
      void Promise.resolve(connection.stop()).catch(() => undefined);
    } catch {
      /* already closed */
    }
  }
}
