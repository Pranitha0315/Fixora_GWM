import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import type { RoadStressCell } from '../../models/drivesense.model';
import { cellFootprint } from '../../utils/geohash.util';

export type MapLibreModule = typeof import('maplibre-gl');
type MapLibreMap = import('maplibre-gl').Map;
type MapLibreMarker = import('maplibre-gl').Marker;

/** Replaceable loader so tests never load the real MapLibre. MapLibre is lazy-loaded. */
export const MAPLIBRE_LOADER = new InjectionToken<() => Promise<MapLibreModule>>(
  'FIXORA_MAPLIBRE_LOADER',
  {
    providedIn: 'root',
    factory: () => () =>
      import('maplibre-gl').then(
        (m) => ((m as unknown as { default?: MapLibreModule }).default ?? m) as MapLibreModule,
      ),
  },
);

/** Free, sharp vector street map with 3D buildings (OpenFreeMap, no API key). */
export const BASEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/** Raster OpenStreetMap fallback used when the vector style cannot load. */
const OSM_RASTER_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
} as const;

const VIEW_3D = { pitch: 45, bearing: -15 };
/** Basemap roads used to place each pin on a real road inside its area. */
const ROAD_SOURCE = 'openmaptiles';
const ROAD_LAYER = 'transportation';
const MAJOR_ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
const MINOR_ROADS = new Set(['minor', 'service']);
const ROTATE_DEG_PER_FRAME = 0.12;

type MapState = 'loading' | 'ready' | 'unavailable';

/**
 * DriveSense road stress on a tilted 3D street map (MapLibre GL, lazy-loaded).
 * Each aggregated area is a map pin: colour = stress level, number = rough road %,
 * high-stress pins pulse. The backend sends the centre of each coarse geohash cell,
 * which on the coast can fall in the sea or lagoon, so each pin is moved to the
 * nearest real road inside its own cell (preferring main roads). If no road is
 * known yet, the pin stays at the cell centre. The street map underneath stays clean and
 * sharp (vector tiles with 3D buildings). The manager can tilt, rotate and zoom
 * (right-drag or Ctrl + drag), switch 3D / 2D, auto-rotate, or reset the view.
 * Only aggregated cells are used, never trips or vehicles. Tiles come from
 * OpenFreeMap / OpenStreetMap, which see the viewer's IP address and the map area.
 */
@Component({
  selector: 'app-road-stress-3d-map',
  standalone: true,
  templateUrl: './road-stress-3d-map.html',
  styleUrl: './road-stress-3d-map.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoadStress3dMap {
  readonly cells = input.required<readonly RoadStressCell[]>();
  readonly selectedId = input<string | null>(null);
  readonly height = input(460);

  readonly cellSelected = output<string>();

  protected readonly state = signal<MapState>('loading');
  protected readonly is3d = signal(true);
  protected readonly rotating = signal(false);

  private readonly loader = inject(MAPLIBRE_LOADER);
  private readonly box = viewChild.required<ElementRef<HTMLDivElement>>('box');
  private lib: MapLibreModule | null = null;
  private map: MapLibreMap | null = null;
  private popup: import('maplibre-gl').Popup | null = null;
  private readonly pins = new Map<string, { marker: MapLibreMarker; el: HTMLButtonElement }>();
  /** Pin position on a road inside the cell, per geohash (once found it stays put). */
  private readonly snapped = new Map<string, [number, number]>();
  private frame = 0;
  private destroyed = false;
  private fellBack = false;

  constructor() {
    afterNextRender(() => void this.init());

    effect(() => {
      const cells = this.cells();
      untracked(() => {
        this.renderPins(cells);
        this.fitToCells(this.motion(800));
      });
    });

    effect(() => {
      const id = this.selectedId();
      untracked(() => this.showSelection(id));
    });

    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopRotate();
      this.popup?.remove();
      this.pins.forEach((p) => p.marker.remove());
      this.pins.clear();
      this.map?.remove();
      this.map = null;
    });
  }

  // ---------------------------------------------------------------- controls

  protected toggle3d(): void {
    const next = !this.is3d();
    this.is3d.set(next);
    this.map?.easeTo({
      pitch: next ? VIEW_3D.pitch : 0,
      bearing: next ? VIEW_3D.bearing : 0,
      duration: this.motion(900),
    });
  }

  protected toggleRotate(): void {
    if (this.rotating()) {
      this.stopRotate();
      return;
    }
    if (!this.map) {
      return;
    }
    this.rotating.set(true);
    const spin = (): void => {
      if (!this.map || !this.rotating()) {
        return;
      }
      this.map.setBearing(this.map.getBearing() + ROTATE_DEG_PER_FRAME);
      this.frame = requestAnimationFrame(spin);
    };
    this.frame = requestAnimationFrame(spin);
  }

  protected resetView(): void {
    this.stopRotate();
    this.is3d.set(true);
    this.fitToCells(this.motion(1000));
  }

  // ---------------------------------------------------------------- map setup

  private async init(): Promise<void> {
    if (!supportsWebGl()) {
      this.state.set('unavailable');
      return;
    }

    try {
      this.lib = await this.loader();
    } catch {
      this.state.set('unavailable');
      return;
    }
    if (this.destroyed) {
      return;
    }

    const first = this.cells()[0];
    const map = new this.lib.Map({
      container: this.box().nativeElement,
      style: BASEMAP_STYLE_URL,
      center: first ? [first.lng, first.lat] : [80.0255, 9.6615],
      zoom: 11,
      pitch: VIEW_3D.pitch,
      bearing: VIEW_3D.bearing,
      maxPitch: 70,
      attributionControl: { compact: true },
    });
    this.map = map;

    map.addControl(new this.lib.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new this.lib.ScaleControl({ unit: 'metric' }), 'bottom-right');

    // Stop auto-rotate as soon as the manager grabs the map.
    for (const event of ['mousedown', 'touchstart', 'wheel'] as const) {
      map.on(event, () => this.stopRotate());
    }
    map.on('pitchend', () => this.is3d.set(map.getPitch() > 5));

    map.on('load', () => {
      this.renderPins(this.cells());
      this.fitToCells(0);
      this.state.set('ready');
      this.showSelection(this.selectedId());
    });

    // Once road tiles are loaded, move pins from the cell centre onto a real road.
    map.on('idle', () => this.snapPinsToRoads());

    // Vector basemap unreachable → plain OpenStreetMap tiles (still tiltable).
    map.on('error', () => {
      if (!this.fellBack && !map.isStyleLoaded()) {
        this.fellBack = true;
        map.setStyle(OSM_RASTER_STYLE as unknown as import('maplibre-gl').StyleSpecification);
      }
    });
  }

  /** One pin per aggregated area. Text is set with textContent only. */
  private renderPins(cells: readonly RoadStressCell[]): void {
    const map = this.map;
    const lib = this.lib;
    this.pins.forEach((p) => p.marker.remove());
    this.pins.clear();
    if (!map || !lib) {
      return;
    }

    for (const cell of cells) {
      const pct = Math.round(cell.roughRoadPct);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `ds3d-pin ds3d-pin--${cell.level}`;
      el.setAttribute(
        'aria-label',
        `Area ${cell.geohash}: ${cell.level} stress, ${pct}% rough road, ${cell.vehicles} vehicles`,
      );

      const head = document.createElement('span');
      head.className = 'ds3d-pin-head';
      const label = document.createElement('span');
      label.className = 'ds3d-pin-label';
      label.textContent = `${pct}%`;
      head.append(label);
      const shadow = document.createElement('span');
      shadow.className = 'ds3d-pin-shadow';
      el.append(head, shadow);

      el.addEventListener('click', (event) => {
        event.stopPropagation();
        this.cellSelected.emit(cell.geohash);
        this.openPopup(cell.geohash);
      });

      const marker = new lib.Marker({
        element: el,
        anchor: 'bottom',
        pitchAlignment: 'viewport',
        rotationAlignment: 'viewport',
      })
        .setLngLat(this.position(cell))
        .addTo(map);
      this.pins.set(cell.geohash, { marker, el });
    }
    this.markSelected(this.selectedId());
  }

  private markSelected(id: string | null): void {
    this.pins.forEach((pin, geohash) => {
      pin.el.classList.toggle('ds3d-pin--selected', geohash === id);
      pin.el.setAttribute('aria-pressed', String(geohash === id));
    });
  }

  private showSelection(id: string | null): void {
    this.markSelected(id);
    const map = this.map;
    if (!map || this.state() !== 'ready') {
      return;
    }
    const cell = id ? this.cells().find((c) => c.geohash === id) : undefined;
    if (!cell) {
      this.popup?.remove();
      return;
    }
    this.stopRotate();
    map.flyTo({
      center: this.position(cell),
      zoom: Math.max(map.getZoom(), 13.5),
      pitch: this.is3d() ? VIEW_3D.pitch : 0,
      duration: this.motion(1200),
    });
    this.openPopup(cell.geohash);
  }

  private fitToCells(duration: number): void {
    const map = this.map;
    const cells = this.cells();
    if (!map || !this.lib || cells.length === 0) {
      return;
    }
    const bounds = new this.lib.LngLatBounds();
    for (const cell of cells) {
      const box = cellFootprint(cell);
      bounds.extend([box.west, box.south]);
      bounds.extend([box.east, box.north]);
    }
    map.fitBounds(bounds, {
      padding: { top: 80, bottom: 60, left: 60, right: 60 },
      maxZoom: 13.5,
      pitch: this.is3d() ? VIEW_3D.pitch : 0,
      bearing: this.is3d() ? VIEW_3D.bearing : 0,
      duration,
    });
  }

  /** Popup text is built with textContent only (no HTML from data). */
  private openPopup(geohash: string): void {
    const cell = this.cells().find((c) => c.geohash === geohash);
    if (!cell || !this.map || !this.lib) {
      return;
    }
    const body = document.createElement('div');
    body.className = 'ds3d-popup';
    const title = document.createElement('strong');
    title.textContent = `Area ${cell.geohash} · ${cell.level} stress`;
    const lines = document.createElement('span');
    lines.textContent =
      `${cell.roughRoadPct.toFixed(1)}% rough road · ${cell.potholesPer100Km.toFixed(1)} potholes / 100 km · ` +
      `${cell.vehicles} vehicles · ${cell.trips} trips`;
    body.append(title, lines);

    this.popup?.remove();
    this.popup = new this.lib.Popup({ closeButton: true, offset: [0, -50], maxWidth: '260px' })
      .setLngLat(this.position(cell))
      .setDOMContent(body)
      .addTo(this.map);
  }

  private position(cell: RoadStressCell): [number, number] {
    return this.snapped.get(cell.geohash) ?? [cell.lng, cell.lat];
  }

  /**
   * For each cell not placed yet, find the road vertex inside the cell that is
   * closest to the cell centre (main roads preferred) and move the pin there.
   */
  private snapPinsToRoads(): void {
    const map = this.map;
    const pending = this.cells().filter((c) => !this.snapped.has(c.geohash));
    if (!map || pending.length === 0 || !map.getSource(ROAD_SOURCE)) {
      return;
    }

    const roads = map.querySourceFeatures(ROAD_SOURCE, { sourceLayer: ROAD_LAYER });
    for (const cell of pending) {
      const box = cellFootprint(cell, 0.06);
      const cosLat = Math.cos((cell.lat * Math.PI) / 180);
      let best: [number, number] | null = null;
      let bestScore = Infinity;

      for (const road of roads) {
        const kind = String(road.properties?.['class'] ?? '');
        const penalty = MAJOR_ROADS.has(kind) ? 1 : MINOR_ROADS.has(kind) ? 1.6 : 0;
        if (!penalty) {
          continue;
        }
        const geometry = road.geometry;
        const lines =
          geometry.type === 'LineString' ? [geometry.coordinates] :
          geometry.type === 'MultiLineString' ? geometry.coordinates : [];
        for (const line of lines) {
          for (const [lng, lat] of line as number[][]) {
            if (lng < box.west || lng > box.east || lat < box.south || lat > box.north) {
              continue;
            }
            const dx = (lng - cell.lng) * cosLat;
            const dy = lat - cell.lat;
            const score = (dx * dx + dy * dy) * penalty;
            if (score < bestScore) {
              bestScore = score;
              best = [lng, lat];
            }
          }
        }
      }

      if (best) {
        this.snapped.set(cell.geohash, best);
        this.pins.get(cell.geohash)?.marker.setLngLat(best);
      }
    }
  }

  private stopRotate(): void {
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    this.rotating.set(false);
  }

  private motion(ms: number): number {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
  }
}

function supportsWebGl(): boolean {
  try {
    if (typeof document === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
      return false;
    }
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
