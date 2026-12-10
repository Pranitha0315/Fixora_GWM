import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import {
  clampRadius,
  isValidLatLng,
  safeColour,
} from '../../utils/geo';

export interface MapMarker {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
  readonly color: string;
  /** Plain text only. Rendered with textContent, never as HTML. */
  readonly label: string;
  readonly pulse?: boolean;
}

export interface MapCircle {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
  /** Radius in metres (clamped). */
  readonly radiusM: number;
  readonly color: string;
  readonly label: string;
}

export type LeafletModule = typeof import('leaflet');

/** Replaceable loader so tests never load the real Leaflet. Leaflet is lazy-loaded. */
export const LEAFLET_LOADER = new InjectionToken<() => Promise<LeafletModule>>(
  'FIXORA_LEAFLET_LOADER',
  { providedIn: 'root', factory: () => () => import('leaflet') },
);

export const DEFAULT_MAP_CENTER: readonly [number, number] = [9.6615, 80.0255];
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_FAILURE_LIMIT = 4;

type MapState = 'loading' | 'ready' | 'unavailable';

/**
 * OpenStreetMap view (Leaflet, lazy-loaded). Privacy: tile requests go to
 * tile.openstreetmap.org and expose the viewer's IP address and the requested
 * map area. Only coordinates are drawn; labels are plain text and are never
 * sent anywhere.
 */
@Component({
  selector: 'fx-osm-map',
  standalone: true,
  templateUrl: './osm-map.html',
  styleUrl: './osm-map.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OsmMap {
  readonly markers = input<readonly MapMarker[]>([]);
  readonly circles = input<readonly MapCircle[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly height = input(340);
  readonly ariaLabel = input('Map');

  readonly markerSelected = output<string>();

  private readonly loader = inject(LEAFLET_LOADER);
  private readonly destroyRef = inject(DestroyRef);
  private readonly box = viewChild.required<ElementRef<HTMLDivElement>>('box');

  protected readonly state = signal<MapState>('loading');
  protected readonly tilesFailed = signal(false);

  private L: LeafletModule | null = null;
  private map: import('leaflet').Map | null = null;
  private layer: import('leaflet').LayerGroup | null = null;
  private tileErrors = 0;
  private tileLoaded = false;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  private readonly validMarkers = computed(() =>
    this.markers().filter((m) => isValidLatLng(m.lat, m.lng)),
  );
  private readonly validCircles = computed(() =>
    this.circles().filter((c) => isValidLatLng(c.lat, c.lng)),
  );

  /** Items dropped because their coordinates were invalid. */
  protected readonly skipped = computed(
    () =>
      this.markers().length -
      this.validMarkers().length +
      (this.circles().length - this.validCircles().length),
  );

  constructor() {
    effect(() => {
      // track inputs and readiness
      this.validMarkers();
      this.validCircles();
      this.selectedId();
      if (this.state() === 'ready') {
        this.draw();
      }
    });

    queueMicrotask(() => {
      void this.init();
    });

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.resizeObserver?.disconnect();
      this.map?.remove();
      this.map = null;
      this.layer = null;
    });
  }

  private async init(): Promise<void> {
    try {
      const L = await this.loader();
      if (this.destroyed) {
        return;
      }
      this.L = L;
      const reduce =
        typeof matchMedia === 'function' &&
        matchMedia('(prefers-reduced-motion: reduce)').matches;
      const map = L.map(this.box().nativeElement, {
        center: [...DEFAULT_MAP_CENTER] as [number, number],
        zoom: 12,
        scrollWheelZoom: false,
        zoomAnimation: !reduce,
        fadeAnimation: !reduce,
        markerZoomAnimation: !reduce,
      });
      const tiles = L.tileLayer(OSM_TILE_URL, {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      });
      tiles.on('tileload', () => {
        this.tileLoaded = true;
        this.tilesFailed.set(false);
      });
      tiles.on('tileerror', () => {
        this.tileErrors += 1;
        if (!this.tileLoaded && this.tileErrors >= TILE_FAILURE_LIMIT) {
          this.tilesFailed.set(true);
        }
      });
      tiles.addTo(map);
      this.layer = L.layerGroup().addTo(map);
      this.map = map;
      if (typeof ResizeObserver === 'function') {
        this.resizeObserver = new ResizeObserver(() => this.map?.invalidateSize());
        this.resizeObserver.observe(this.box().nativeElement);
      }
      this.state.set('ready');
    } catch {
      if (!this.destroyed) {
        this.state.set('unavailable');
      }
    }
  }

  private draw(): void {
    const L = this.L;
    const map = this.map;
    const layer = this.layer;
    if (!L || !map || !layer) {
      return;
    }
    layer.clearLayers();
    const points: [number, number][] = [];

    for (const c of this.validCircles()) {
      const colour = safeColour(c.color);
      const circle = L.circle([c.lat, c.lng], {
        radius: clampRadius(c.radiusM),
        color: colour,
        fillColor: colour,
        fillOpacity: 0.35,
        weight: 1,
      });
      circle.bindTooltip(this.textNode(c.label));
      circle.addTo(layer);
      points.push([c.lat, c.lng]);
    }

    const selected = this.selectedId();
    for (const m of this.validMarkers()) {
      const dot = document.createElement('span');
      dot.className = 'osm-dot' + (m.pulse ? ' osm-dot--pulse' : '') + (m.id === selected ? ' osm-dot--selected' : '');
      dot.style.background = safeColour(m.color);
      const icon = L.divIcon({ className: 'osm-marker', html: dot, iconSize: [22, 22], iconAnchor: [11, 11] });
      const marker = L.marker([m.lat, m.lng], { icon, title: m.label, alt: m.label, keyboard: true });
      marker.on('click', () => this.markerSelected.emit(m.id));
      marker.bindTooltip(this.textNode(m.label));
      marker.addTo(layer);
      points.push([m.lat, m.lng]);
    }

    if (points.length > 0) {
      map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 15 });
    } else {
      map.setView([...DEFAULT_MAP_CENTER] as [number, number], 12);
    }
  }

  /** Plain-text node: customer-controlled text is never parsed as HTML. */
  private textNode(text: string): HTMLElement {
    const span = document.createElement('span');
    span.textContent = text;
    return span;
  }
}
