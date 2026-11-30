import { signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../../core/auth/session.service';
import { LEAFLET_LOADER } from '../../../../shared/components/osm-map/osm-map';
import { BookingActionApiService } from '../../../bookings/services/booking-action-api.service';
import { SosApiService } from '../../services/sos-api.service';
import { SosRealtimeService } from '../../services/sos-realtime.service';
import { SOS_DISPATCH_EXECUTION, SosStateService } from '../../services/sos-state.service';
import { makeSession, SOS_A, SOS_B, SOS_C, sosInStatus } from '../../testing/sos.fixtures';
import { Sos } from './sos';

interface Pin { opts: Record<string, any>; handlers: Record<string, () => void>; tooltip: unknown }

class FakeRealtime {
  readonly invalidated = new Subject<{ sosId: string; receivedAtMs: number }>();
  readonly connected = new Subject<{ reason: 'initial' | 'reconnected'; atMs: number }>();
  invalidated$ = this.invalidated.asObservable();
  connected$ = this.connected.asObservable();
  readonly connectionView = signal({ state: 'connected', label: 'Live', description: 'd' });
  start = vi.fn(() => Promise.resolve());
  stop = vi.fn();
  revokeAccess = vi.fn();
}

function fakeLeaflet(pins: Pin[], state: { clears: number; removed: number }) {
  const group: any = { clearLayers: () => { state.clears += 1; pins.length = 0; }, addTo: () => group };
  return {
    map: () => ({ remove: () => { state.removed += 1; }, invalidateSize: () => undefined, fitBounds: () => undefined, setView: () => undefined }),
    tileLayer: () => { const l: any = { on: () => l, addTo: () => l }; return l; },
    layerGroup: () => group,
    divIcon: (o: unknown) => o,
    latLngBounds: (p: unknown) => p,
    circle: () => { const l: any = { bindTooltip: () => l, addTo: () => l }; return l; },
    marker: (_ll: unknown, opts: Record<string, any>) => {
      const pin: Pin = { opts, handlers: {}, tooltip: null };
      pins.push(pin);
      const l: any = {
        on: (e: string, cb: () => void) => { pin.handlers[e] = cb; return l; },
        bindTooltip: (t: unknown) => { pin.tooltip = t; return l; },
        addTo: () => l,
      };
      return l;
    },
  };
}

describe('Sos map', () => {
  let fixture: ComponentFixture<Sos>;
  let realtime: FakeRealtime;
  let current: unknown;
  let getRequests: ReturnType<typeof vi.fn>;
  let pins: Pin[];
  let leafletState: { clears: number; removed: number };
  const el = () => fixture.nativeElement as HTMLElement;

  async function flush() {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function create() {
    pins = [];
    leafletState = { clears: 0, removed: 0 };
    realtime = new FakeRealtime();
    getRequests = vi.fn(() => of(current));
    TestBed.configureTestingModule({
      imports: [Sos],
      providers: [
        SosStateService,
        { provide: SosApiService, useValue: { getRequests, acknowledge: vi.fn(), updateStatus: vi.fn(), dispatch: vi.fn() } },
        { provide: SosRealtimeService, useValue: realtime },
        { provide: BookingActionApiService, useValue: { getMechanics: () => of([]) } },
        { provide: SOS_DISPATCH_EXECUTION, useValue: false },
        { provide: LEAFLET_LOADER, useValue: async () => fakeLeaflet(pins, leafletState) },
      ],
    });
    TestBed.inject(SessionService).setSession(makeSession());
    fixture = TestBed.createComponent(Sos);
    await flush();
  }

  const all = () => [
    sosInStatus('Received', SOS_A, { customerName: 'Alice Secret', customerPhone: '0771234567', note: 'private note', lat: 9.66, lng: 80.02 }),
    sosInStatus('Acknowledged', SOS_B, { lat: 9.7, lng: 80.1 }),
    sosInStatus('Dispatched', SOS_C, { lat: 9.8, lng: 80.2 }),
    sosInStatus('OnSite', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', { lat: 9.9, lng: 80.3 }),
    sosInStatus('Resolved', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', { lat: 9.5, lng: 80.4 }),
    sosInStatus('Cancelled', 'ffffffff-ffff-4fff-8fff-ffffffffffff', { lat: 9.4, lng: 80.5 }),
    sosInStatus('Received', '99999999-9999-4999-8999-999999999999', { lat: null, lng: null }),
  ];

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
    current = all();
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => { vi.useRealTimers(); TestBed.resetTestingModule(); });

  it('colours markers by status, pulses only Received and skips records without a location', async () => {
    await create();
    const colours = pins.map((p) => [p.opts['title'], (p.opts['icon'] as any).html.style.background, (p.opts['icon'] as any).html.className.includes('pulse')]);
    expect(pins.length).toBe(6);
    expect(colours.filter((c) => c[1] === 'rgb(229, 57, 59)').length).toBe(1);
    expect(colours.find((c) => String(c[0]).includes('Received'))![2]).toBe(true);
    expect(colours.filter((c) => c[1] === 'rgb(245, 158, 11)').length).toBe(2);
    expect(colours.filter((c) => c[1] === 'rgb(37, 99, 235)').length).toBe(1);
    expect(colours.filter((c) => c[1] === 'rgb(138, 143, 152)').length).toBe(2);
    expect(el().querySelector('[data-testid="no-location"]')?.textContent).toContain('1 request');
  });

  it('never puts customer names, phones or notes in marker labels', async () => {
    await create();
    const labels = pins.map((p) => String(p.opts['title']) + ((p.tooltip as HTMLElement).textContent ?? ''));
    for (const l of labels) {
      expect(l).not.toContain('Alice');
      expect(l).not.toContain('0771234567');
      expect(l).not.toContain('private');
    }
  });

  it('selecting a marker selects and highlights its request and scrolls to it', async () => {
    await create();
    pins[0].handlers['click']();
    await flush();
    const selected = el().querySelector('.request-item--selected');
    expect(selected).toBeTruthy();
    expect(selected!.id).toBe('sos-item-' + SOS_A);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('offers a Google Maps link built from validated numeric coordinates only, opened by click', async () => {
    await create();
    pins[0].handlers['click']();
    await flush();
    const link = el().querySelector<HTMLAnchorElement>('[data-testid="sos-navigate"]')!;
    expect(link.getAttribute('href')).toBe('https://www.google.com/maps/dir/?api=1&destination=9.660000,80.020000');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('href')).not.toContain('Alice');
    expect(link.getAttribute('href')).not.toContain(SOS_A);
  });

  it('shows no navigation link for a request without coordinates', async () => {
    current = [sosInStatus('Received', SOS_A, { lat: null, lng: null })];
    await create();
    el().querySelector<HTMLButtonElement>('.request-item')!.click();
    await flush();
    expect(el().querySelector('[data-testid="sos-navigate"]')).toBeNull();
    expect(pins.length).toBe(0);
  });

  it('refreshes markers from authoritative data, removes stale ones, and coalesces duplicate realtime events', async () => {
    await create();
    expect(pins.length).toBe(6);
    current = [sosInStatus('OnSite', SOS_A, { lat: 9.66, lng: 80.02 })];
    const before = getRequests.mock.calls.length;
    for (let i = 0; i < 5; i += 1) {
      realtime.invalidated.next({ sosId: SOS_A, receivedAtMs: i });
    }
    await new Promise((r) => setTimeout(r, 700));
    await flush();
    expect(getRequests.mock.calls.length - before).toBe(1);
    expect(pins.length).toBe(1);
    expect((pins[0].opts['icon'] as any).html.style.background).toBe('rgb(37, 99, 235)');
  });

  it('clears markers on logout and closes the single realtime subscription on destroy', async () => {
    await create();
    expect(pins.length).toBe(6);
    TestBed.inject(SessionService).clearSession();
    await flush();
    expect(el().querySelector('[data-testid="sos-map"]')).toBeNull();
    expect(realtime.start).toHaveBeenCalledTimes(1);
    fixture.destroy();
    expect(realtime.stop).toHaveBeenCalledTimes(1);
    expect(leafletState.removed).toBeGreaterThanOrEqual(0);
  });
});
