import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../../core/auth/session.service';
import { ToastService } from '../../../../shared/services/toast.service';
import type { WorkshopHubConnection } from '../../../job-cards/models/workshop-realtime-contract.model';
import { makeSession } from '../../../sos/testing/sos.fixtures';
import { NOTIFICATION_HUB_CONNECTION_FACTORY, NotificationInboxService } from '../../services/notification-inbox.service';
import { NotificationsApiService } from '../../services/notifications-api.service';
import { validateNotification, validateUnreadCount } from '../../utils/notification.validator';
import { API_CONFIG } from '../../../../core/config/api.config';
import { Notifications } from './notifications';

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const raw = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  type: 'booking',
  title: `Title ${id.slice(0, 2)}`,
  body: 'Body text',
  entityType: null,
  entityId: null,
  jobId: null,
  data: { secret: 'x' },
  read: false,
  createdAt: '2026-11-30T05:00:00Z',
  ...over,
});

describe('notification validator', () => {
  it('accepts a DTO and drops the data bag', () => {
    const n = validateNotification(raw(ID1));
    expect(n.title).toBe('Title 11');
    expect((n as unknown as Record<string, unknown>)['data']).toBeUndefined();
  });

  it('rejects bad ids, missing flags and bad dates', () => {
    expect(() => validateNotification(raw('nope'))).toThrow();
    expect(() => validateNotification({ ...raw(ID1), read: 'no' })).toThrow();
    expect(() => validateNotification({ ...raw(ID1), createdAt: 'zzz' })).toThrow();
    expect(() => validateNotification(null)).toThrow();
  });

  it('validates the unread count', () => {
    expect(validateUnreadCount({ count: 3 })).toBe(3);
    expect(() => validateUnreadCount({ count: -1 })).toThrow();
    expect(() => validateUnreadCount({})).toThrow();
  });
});

describe('Notifications inbox and realtime (mocked API and hub)', () => {
  let handlers: Map<string, (...a: unknown[]) => void>;
  let conn: WorkshopHubConnection & { stopped: boolean; reconnected?: () => void };
  let api: {
    list: ReturnType<typeof vi.fn>;
    unreadCount: ReturnType<typeof vi.fn>;
    markRead: ReturnType<typeof vi.fn>;
    markAllRead: ReturnType<typeof vi.fn>;
  };
  let session: SessionService;

  function setup(listRows: Record<string, unknown>[] = [raw(ID1)], count = 1) {
    handlers = new Map();
    conn = {
      stopped: false,
      start: () => Promise.resolve(),
      stop() {
        conn.stopped = true;
        return Promise.resolve();
      },
      on: (e, h) => {
        handlers.set(e, h);
      },
      off: (e) => {
        handlers.delete(e);
      },
      onclose: () => undefined,
      onreconnecting: () => undefined,
      onreconnected: (cb) => {
        conn.reconnected = () => cb();
      },
    };
    api = {
      list: vi.fn(() => of(listRows.map((r) => validateNotification(r)))),
      unreadCount: vi.fn(() => of(count)),
      markRead: vi.fn(() => of(undefined)),
      markAllRead: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [Notifications],
      providers: [
        provideRouter([]),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://localhost:7080' } },
        { provide: NotificationsApiService, useValue: api },
        { provide: NOTIFICATION_HUB_CONNECTION_FACTORY, useValue: () => conn },
      ],
    });
    session = TestBed.inject(SessionService);
    session.setSession(makeSession());
    return TestBed.inject(NotificationInboxService);
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('loads the authoritative list and unread count once and subscribes only to "notification"', async () => {
    const inbox = setup();
    inbox.start();
    inbox.start();
    await Promise.resolve();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(inbox.unreadCount()).toBe(1);
    expect([...handlers.keys()]).toEqual(['notification']);
    expect(inbox.realtime()).toBe('connected');
  });

  it('renders the inbox page with unread state and marks items read', () => {
    setup();
    const f = TestBed.createComponent(Notifications);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('[data-testid="notification-item"]').length).toBe(1);
    expect(el.querySelector('[data-testid="notifications-summary"]')?.textContent).toContain('1');
    (el.querySelector('.item .btn') as HTMLButtonElement).click();
    expect(api.markRead).toHaveBeenCalledWith(ID1);
    f.detectChanges();
    expect(el.querySelector('.item--unread')).toBeNull();
    (el.querySelector('[data-testid="mark-all-read"]') as HTMLButtonElement).click();
    f.detectChanges();
  });

  it('shows an empty state', () => {
    setup([], 0);
    const f = TestBed.createComponent(Notifications);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-testid="notifications-empty"]')).toBeTruthy();
  });

  it('shows a truthful failure state', () => {
    setup();
    api.list.mockReturnValue(throwError(() => new Error('x')));
    const f = TestBed.createComponent(Notifications);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-testid="notifications-error"]')).toBeTruthy();
  });

  it('toasts a new event once with the title only, de-duplicates it and coalesces count refreshes', async () => {
    vi.useFakeTimers();
    const inbox = setup();
    const spy = vi.spyOn(TestBed.inject(ToastService), 'show');
    inbox.start();
    await Promise.resolve();
    handlers.get('notification')!(raw(ID2));
    handlers.get('notification')!(raw(ID2));
    handlers.get('notification')!(raw(ID2));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].title).toBe('Title 22');
    expect(spy.mock.calls[0][0].message).toBeUndefined();
    expect(inbox.items().length).toBe(2);
    api.unreadCount.mockClear();
    vi.advanceTimersByTime(500);
    expect(api.unreadCount).toHaveBeenCalledTimes(1);
  });

  it('never toasts events already in the snapshot, malformed or already-read events', async () => {
    const inbox = setup();
    const spy = vi.spyOn(TestBed.inject(ToastService), 'show');
    inbox.start();
    await Promise.resolve();
    handlers.get('notification')!(raw(ID1));
    handlers.get('notification')!({ id: 'bad' });
    handlers.get('notification')!(raw(ID2, { read: true }));
    expect(spy).not.toHaveBeenCalled();
  });

  it('never toasts an event that arrives before the initial snapshot', () => {
    const inbox = setup();
    api.list.mockReturnValue(new Subject<never>());
    const spy = vi.spyOn(TestBed.inject(ToastService), 'show');
    inbox.start();
    handlers.get('notification')!(raw(ID2));
    expect(spy).not.toHaveBeenCalled();
  });

  it('catches up through the API after a reconnect without toasting', async () => {
    const inbox = setup();
    const spy = vi.spyOn(TestBed.inject(ToastService), 'show');
    inbox.start();
    await Promise.resolve();
    api.list.mockReturnValue(of([validateNotification(raw(ID1)), validateNotification(raw(ID2))]));
    conn.reconnected?.();
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(inbox.items().length).toBe(2);
    expect(spy).not.toHaveBeenCalled();
  });

  it('clears items, count and the connection on logout and ignores later events', async () => {
    const inbox = setup();
    const spy = vi.spyOn(TestBed.inject(ToastService), 'show');
    inbox.start();
    await Promise.resolve();
    const handler = handlers.get('notification')!;
    session.clearSession();
    TestBed.tick();
    expect(inbox.items()).toEqual([]);
    expect(inbox.unreadCount()).toBeNull();
    expect(conn.stopped).toBe(true);
    handler(raw(ID2));
    expect(spy).not.toHaveBeenCalled();
    expect(inbox.realtime()).toBe('off');
  });

  it('does not retry a failed mark-read automatically', () => {
    const inbox = setup();
    inbox.start();
    api.markRead.mockReturnValue(throwError(() => new Error('x')));
    inbox.markRead(ID1);
    expect(api.markRead).toHaveBeenCalledTimes(1);
    expect(inbox.error()).toBe('action-failed');
  });
  it('NT-LINK toast for a new booking request carries an Open booking link', async () => {
    const inbox = setup();
    const spy = vi.spyOn(TestBed.inject(ToastService), 'show');
    inbox.start();
    await Promise.resolve();
    const bookingId = '33333333-3333-4333-8333-333333333333';
    handlers.get('notification')!(raw(ID2, { entityType: 'booking', entityId: bookingId }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].link).toEqual({
      label: 'Open booking',
      commands: ['/bookings'],
      queryParams: { open: bookingId },
    });
  });
});
