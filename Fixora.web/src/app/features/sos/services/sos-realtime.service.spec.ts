import { TestBed } from '@angular/core/testing';
import type { RetryContext } from '@microsoft/signalr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../core/auth/session.service';
import { API_CONFIG } from '../../../core/config/api.config';
import {
  WORKSHOP_REALTIME_EVENTS,
  WORKSHOP_REALTIME_RECONNECT_DELAYS_MS,
} from '../../job-cards/models/workshop-realtime-contract.model';
import type {
  WorkshopHubConnection,
  WorkshopHubConnectionConfig,
} from '../../job-cards/models/workshop-realtime-contract.model';
import { makeSession, rawSos, SOS_A } from '../testing/sos.fixtures';
import {
  classifySosRealtimePayload,
  SOS_HUB_CONNECTION_FACTORY,
  SOS_REALTIME_EVENT,
  SosRealtimeService,
} from './sos-realtime.service';

class FakeConnection implements WorkshopHubConnection {
  readonly handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  readonly startSpy = vi.fn(() => Promise.resolve());
  readonly stopSpy = vi.fn(() => Promise.resolve());
  private closeCb: ((error?: Error) => void) | null = null;
  private reconnectingCb: (() => void) | null = null;
  private reconnectedCb: (() => void) | null = null;

  constructor(readonly config: WorkshopHubConnectionConfig) {}

  start(): Promise<void> {
    return this.startSpy();
  }
  stop(): Promise<void> {
    return this.stopSpy();
  }
  on(name: string, handler: (...args: unknown[]) => void): void {
    const set = this.handlers.get(name) ?? new Set();
    set.add(handler);
    this.handlers.set(name, set);
  }
  off(name: string, handler: (...args: unknown[]) => void): void {
    this.handlers.get(name)?.delete(handler);
  }
  onclose(cb: (error?: Error) => void): void {
    this.closeCb = cb;
  }
  onreconnecting(cb: () => void): void {
    this.reconnectingCb = cb;
  }
  onreconnected(cb: () => void): void {
    this.reconnectedCb = cb;
  }
  emit(name: string, ...args: unknown[]): void {
    for (const handler of [...(this.handlers.get(name) ?? [])]) {
      handler(...args);
    }
  }
  reconnecting(): void {
    this.reconnectingCb?.();
  }
  reconnected(): void {
    this.reconnectedCb?.();
  }
  close(error?: Error): void {
    this.closeCb?.(error);
  }
}

describe('SosRealtimeService', () => {
  let connections: FakeConnection[];
  let service: SosRealtimeService;
  let session: SessionService;

  beforeEach(() => {
    connections = [];
    TestBed.configureTestingModule({
      providers: [
        SosRealtimeService,
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
        {
          provide: SOS_HUB_CONNECTION_FACTORY,
          useValue: (config: WorkshopHubConnectionConfig) => {
            const connection = new FakeConnection(config);
            connections.push(connection);
            return connection;
          },
        },
      ],
    });
    session = TestBed.inject(SessionService);
    session.setSession(makeSession());
    service = TestBed.inject(SosRealtimeService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('subscribes only to sos.updated on the verified hub path', async () => {
    await service.start();
    expect(connections).toHaveLength(1);
    expect(connections[0].config.url).toBe('https://api.fixora.test/hubs/fixora');
    expect([...connections[0].handlers.keys()]).toEqual([SOS_REALTIME_EVENT]);
    expect(SOS_REALTIME_EVENT).toBe('sos.updated');
    expect(service.status()).toBe('connected');
    expect(service.connectionView().state).toBe('connected');
  });

  it('keeps the four Day06 workshop events untouched', () => {
    expect(Object.values(WORKSHOP_REALTIME_EVENTS).sort()).toEqual([
      'approval.updated',
      'changeRequest.updated',
      'job.updated',
      'queue.updated',
    ]);
  });

  it('never embeds the token in the URL and supplies it dynamically', async () => {
    await service.start();
    const { config } = connections[0];
    expect(config.url).not.toContain('token');
    expect(config.accessTokenFactory()).toBe('token-mgr-001');
  });

  it('avoids duplicate connections on repeated start', async () => {
    await Promise.all([service.start(), service.start()]);
    await service.start();
    expect(connections).toHaveLength(1);
  });

  it('emits identifier-only invalidations for valid payloads', async () => {
    await service.start();
    const seen: unknown[] = [];
    service.invalidated$.subscribe((s) => seen.push(s));
    connections[0].emit(SOS_REALTIME_EVENT, rawSos());
    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0] as object).sort()).toEqual(['receivedAtMs', 'sosId']);
    expect((seen[0] as { sosId: string }).sosId).toBe(SOS_A);
  });

  it.each([null, undefined, 'x', 3, [], {}, rawSos({ status: 'Bogus' }), rawSos({ id: 'x' }), rawSos({ lat: 200 })])(
    'drops malformed payload %#',
    async (payload) => {
      await service.start();
      const seen: unknown[] = [];
      service.invalidated$.subscribe((s) => seen.push(s));
      connections[0].emit(SOS_REALTIME_EVENT, payload);
      expect(seen).toHaveLength(0);
      expect(classifySosRealtimePayload(payload)).toBeNull();
    },
  );

  it('announces connect and reconnect and reflects truthful state', async () => {
    const reasons: string[] = [];
    service.connected$.subscribe((e) => reasons.push(e.reason));
    await service.start();
    connections[0].reconnecting();
    expect(service.status()).toBe('reconnecting');
    expect(service.connectionView().state).toBe('reconnecting');
    connections[0].reconnected();
    expect(service.status()).toBe('connected');
    expect(reasons).toEqual(['initial', 'reconnected']);
  });

  it('reports unavailable when the connection closes or fails to start', async () => {
    await service.start();
    connections[0].close(new Error('boom'));
    expect(service.status()).toBe('failed');
    expect(service.connectionView().state).toBe('unavailable');
    expect(service.failure()).toBe('connection-closed');
  });

  it('reports connect-failed when start rejects and stays quiet', async () => {
    TestBed.resetTestingModule();
    connections = [];
    TestBed.configureTestingModule({
      providers: [
        SosRealtimeService,
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
        {
          provide: SOS_HUB_CONNECTION_FACTORY,
          useValue: (config: WorkshopHubConnectionConfig) => {
            const connection = new FakeConnection(config);
            connection.startSpy.mockImplementation(() => Promise.reject(new Error('net')));
            connections.push(connection);
            return connection;
          },
        },
      ],
    });
    TestBed.inject(SessionService).setSession(makeSession());
    const failing = TestBed.inject(SosRealtimeService);
    await failing.start();
    expect(failing.status()).toBe('failed');
    expect(failing.failure()).toBe('connect-failed');
  });

  it('follows the approved reconnect schedule and stops after the session ends', async () => {
    await service.start();
    const { reconnectPolicy } = connections[0].config;
    const delays = WORKSHOP_REALTIME_RECONNECT_DELAYS_MS.map((_, i) =>
      reconnectPolicy.nextRetryDelayInMilliseconds({ previousRetryCount: i } as RetryContext),
    );
    expect(delays).toEqual([...WORKSHOP_REALTIME_RECONNECT_DELAYS_MS]);
    expect(
      reconnectPolicy.nextRetryDelayInMilliseconds({
        previousRetryCount: WORKSHOP_REALTIME_RECONNECT_DELAYS_MS.length,
      } as RetryContext),
    ).toBeNull();
    session.clearSession();
    expect(
      reconnectPolicy.nextRetryDelayInMilliseconds({ previousRetryCount: 0 } as RetryContext),
    ).toBeNull();
  });

  it('tears down and unsubscribes on logout', async () => {
    await service.start();
    TestBed.tick();
    session.clearSession();
    TestBed.tick();
    expect(connections[0].stopSpy).toHaveBeenCalledTimes(1);
    expect(connections[0].handlers.get(SOS_REALTIME_EVENT)?.size).toBe(0);
    expect(service.status()).toBe('disconnected');
    expect(connections[0].config.accessTokenFactory()).toBe('');
  });

  it('tears down when the account is replaced', async () => {
    await service.start();
    TestBed.tick();
    session.setSession(makeSession('mgr-002'));
    TestBed.tick();
    expect(connections[0].stopSpy).toHaveBeenCalledTimes(1);
    expect(service.failure()).toBe('session-ended');
  });

  it('tears down when manager access is revoked', async () => {
    await service.start();
    TestBed.tick();
    session.setSession(makeSession('mgr-001', ['PlatformAdmin']));
    TestBed.tick();
    expect(connections[0].stopSpy).toHaveBeenCalled();
    expect(service.status()).toBe('disconnected');
  });

  it('revokeAccess closes the connection with access-revoked', async () => {
    await service.start();
    service.revokeAccess();
    expect(connections[0].stopSpy).toHaveBeenCalledTimes(1);
    expect(service.failure()).toBe('access-revoked');
  });

  it('does not connect without a manager session', async () => {
    session.clearSession();
    await service.start();
    expect(connections).toHaveLength(0);
    expect(service.failure()).toBe('session-unavailable');
  });

  it('ignores events after stop', async () => {
    await service.start();
    const handler = [...(connections[0].handlers.get(SOS_REALTIME_EVENT) ?? [])][0];
    const seen: unknown[] = [];
    service.invalidated$.subscribe((s) => seen.push(s));
    service.stop();
    handler?.(rawSos());
    expect(seen).toHaveLength(0);
  });

  it('serializes a restart after an async stop (no overlapping connections)', async () => {
    let releaseStop: () => void = () => undefined;
    TestBed.resetTestingModule();
    connections = [];
    TestBed.configureTestingModule({
      providers: [
        SosRealtimeService,
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
        {
          provide: SOS_HUB_CONNECTION_FACTORY,
          useValue: (config: WorkshopHubConnectionConfig) => {
            const connection = new FakeConnection(config);
            if (connections.length === 0) {
              connection.stopSpy.mockImplementation(
                () => new Promise<void>((resolve) => (releaseStop = resolve)),
              );
            }
            connections.push(connection);
            return connection;
          },
        },
      ],
    });
    TestBed.inject(SessionService).setSession(makeSession());
    const svc = TestBed.inject(SosRealtimeService);
    await svc.start();
    svc.stop();
    const restart = svc.start();
    expect(connections).toHaveLength(1);
    releaseStop();
    await restart;
    expect(connections).toHaveLength(2);
  });

  it('completes streams and closes on destroy', async () => {
    await service.start();
    const complete = vi.fn();
    service.invalidated$.subscribe({ complete });
    service.ngOnDestroy();
    expect(complete).toHaveBeenCalled();
    expect(connections[0].stopSpy).toHaveBeenCalledTimes(1);
  });
});
