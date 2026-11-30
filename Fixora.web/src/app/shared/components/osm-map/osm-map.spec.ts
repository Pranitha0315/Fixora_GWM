import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LEAFLET_LOADER, OsmMap } from './osm-map';
import type { MapCircle, MapMarker } from './osm-map';

interface Recorded {
  maps: { removed: boolean; fit: unknown[]; views: unknown[]; opts: Record<string, unknown> }[];
  markers: { latlng: unknown; opts: Record<string, any>; tooltip: unknown; handlers: Record<string, () => void> }[];
  circles: { latlng: unknown; opts: Record<string, any>; tooltip: unknown }[];
  tile: { url: string; opts: Record<string, any>; handlers: Record<string, () => void> }[];
  cleared: number;
}

function fakeLeaflet(rec: Recorded) {
  const layerGroup = () => {
    const g: any = { clearLayers: () => { rec.cleared += 1; }, addTo: () => g };
    return g;
  };
  return {
    map: (_el: unknown, opts: Record<string, unknown>) => {
      const m = { removed: false, fit: [] as unknown[], views: [] as unknown[], opts };
      rec.maps.push(m);
      return {
        remove: () => { m.removed = true; },
        invalidateSize: () => undefined,
        fitBounds: (...a: unknown[]) => { m.fit.push(a); },
        setView: (...a: unknown[]) => { m.views.push(a); },
      };
    },
    tileLayer: (url: string, opts: Record<string, any>) => {
      const t = { url, opts, handlers: {} as Record<string, () => void> };
      rec.tile.push(t);
      const l: any = { on: (e: string, cb: () => void) => { t.handlers[e] = cb; return l; }, addTo: () => l };
      return l;
    },
    layerGroup,
    divIcon: (o: unknown) => o,
    latLngBounds: (p: unknown) => p,
    circle: (latlng: unknown, opts: Record<string, any>) => {
      const c = { latlng, opts, tooltip: null as unknown };
      rec.circles.push(c);
      const l: any = { bindTooltip: (t: unknown) => { c.tooltip = t; return l; }, addTo: () => l };
      return l;
    },
    marker: (latlng: unknown, opts: Record<string, any>) => {
      const m = { latlng, opts, tooltip: null as unknown, handlers: {} as Record<string, () => void> };
      rec.markers.push(m);
      const l: any = {
        on: (e: string, cb: () => void) => { m.handlers[e] = cb; return l; },
        bindTooltip: (t: unknown) => { m.tooltip = t; return l; },
        addTo: () => l,
      };
      return l;
    },
  };
}

const empty = (): Recorded => ({ maps: [], markers: [], circles: [], tile: [], cleared: 0 });

@Component({
  imports: [OsmMap],
  template: `<fx-osm-map [markers]="markers()" [circles]="circles()" [selectedId]="selected()" (markerSelected)="picked.push($event)" />`,
})
class Host {
  markers = signal<readonly MapMarker[]>([]);
  circles = signal<readonly MapCircle[]>([]);
  selected = signal<string | null>(null);
  picked: string[] = [];
}

async function setup(loader: () => Promise<unknown>) {
  TestBed.configureTestingModule({ providers: [{ provide: LEAFLET_LOADER, useValue: loader }] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((r) => setTimeout(r, 0));
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('OsmMap', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('loads Leaflet lazily, uses OSM tiles with contributor attribution and states the privacy impact', async () => {
    const rec = empty();
    const fixture = await setup(async () => fakeLeaflet(rec));
    expect(rec.tile[0].url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(rec.tile[0].opts['attribution']).toContain('OpenStreetMap');
    expect(rec.tile[0].opts['attribution']).toContain('contributors');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('IP address');
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="region"]')).toBeTruthy();
  });

  it('draws markers and circles, skips invalid coordinates and says so', async () => {
    const rec = empty();
    const fixture = await setup(async () => fakeLeaflet(rec));
    fixture.componentInstance.markers.set([
      { id: 'a', lat: 9.66, lng: 80.02, color: '#e5393b', label: 'A' },
      { id: 'bad', lat: 999, lng: 80, color: '#e5393b', label: 'Bad' },
      { id: 'nan', lat: NaN, lng: 80, color: '#e5393b', label: 'NaN' },
    ]);
    fixture.componentInstance.circles.set([
      { id: 'c', lat: 9.7, lng: 80.0, radiusM: 5, color: '#22c55e', label: 'C' },
      { id: 'cbad', lat: 0, lng: 500, radiusM: 5000, color: '#22c55e', label: 'CB' },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(rec.markers.map((m) => m.opts['title'])).toEqual(['A']);
    expect(rec.circles.length).toBe(1);
    expect(rec.circles[0].opts['radius']).toBe(200);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="skipped"]')?.textContent).toContain('3 location');
  });

  it('renders malicious labels as text, never as HTML, and sanitises colours', async () => {
    const rec = empty();
    const fixture = await setup(async () => fakeLeaflet(rec));
    const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    fixture.componentInstance.markers.set([{ id: 'x', lat: 9.6, lng: 80, color: 'red;background:url(//evil)', label: evil }]);
    fixture.componentInstance.circles.set([{ id: 'y', lat: 9.6, lng: 80, radiusM: 1000, color: 'javascript:1', label: evil }]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const tip = rec.markers[0].tooltip as HTMLElement;
    expect(tip instanceof HTMLElement).toBe(true);
    expect(tip.textContent).toBe(evil);
    expect(tip.querySelector('img, script')).toBeNull();
    const ctip = rec.circles[0].tooltip as HTMLElement;
    expect(ctip.querySelector('img, script')).toBeNull();
    const icon = (rec.markers[0].opts['icon'] as { html: HTMLElement }).html;
    expect(icon.style.background).not.toContain('evil');
    expect(rec.circles[0].opts['color']).toBe('#8a8f98');
  });

  it('emits the marker id on selection and marks the selected marker', async () => {
    const rec = empty();
    const fixture = await setup(async () => fakeLeaflet(rec));
    fixture.componentInstance.markers.set([{ id: 'sos-1', lat: 9.6, lng: 80, color: '#e5393b', label: 'One', pulse: true }]);
    fixture.componentInstance.selected.set('sos-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    rec.markers[rec.markers.length - 1].handlers['click']();
    expect(fixture.componentInstance.picked).toEqual(['sos-1']);
    const html = (rec.markers[rec.markers.length - 1].opts['icon'] as { html: HTMLElement }).html;
    expect(html.className).toContain('osm-dot--selected');
    expect(html.className).toContain('osm-dot--pulse');
  });

  it('shows an unavailable fallback when Leaflet cannot load', async () => {
    const fixture = await setup(async () => { throw new Error('chunk failed'); });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="map-unavailable"]')).toBeTruthy();
  });

  it('reports a tile failure after repeated tile errors with none loaded', async () => {
    const rec = empty();
    const fixture = await setup(async () => fakeLeaflet(rec));
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="tiles-failed"]')).toBeNull();
    for (let i = 0; i < 4; i += 1) {
      rec.tile[0].handlers['tileerror']();
    }
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="tiles-failed"]')).toBeTruthy();
    rec.tile[0].handlers['tileload']();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="tiles-failed"]')).toBeNull();
  });

  it('removes the map when destroyed and ignores a Leaflet load that finishes afterwards', async () => {
    const rec = empty();
    const fixture = await setup(async () => fakeLeaflet(rec));
    fixture.destroy();
    expect(rec.maps[0].removed).toBe(true);

    const rec2 = empty();
    let release: (v: unknown) => void = () => undefined;
    const pending = new Promise((r) => { release = r; });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: LEAFLET_LOADER, useValue: () => pending }] });
    const f2 = TestBed.createComponent(Host);
    f2.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    f2.destroy();
    release(fakeLeaflet(rec2));
    await new Promise((r) => setTimeout(r, 0));
    expect(rec2.maps.length).toBe(0);
  });

  it('turns off animation when reduced motion is requested', async () => {
    const original = globalThis.matchMedia;
    globalThis.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof matchMedia;
    const rec = empty();
    await setup(async () => fakeLeaflet(rec));
    expect(rec.maps[0].opts['zoomAnimation']).toBe(false);
    expect(rec.maps[0].opts['markerZoomAnimation']).toBe(false);
    globalThis.matchMedia = original;
  });
});
