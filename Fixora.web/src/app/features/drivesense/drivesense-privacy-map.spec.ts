import { TestBed } from '@angular/core/testing';

import { MAPLIBRE_LOADER } from './components/road-stress-3d-map/road-stress-3d-map';
import { MIN_AGGREGATION_VEHICLES } from './models/drivesense.model';
import type { RoadStressCell } from './models/drivesense.model';
import { RoadStressHeatmap } from './components/road-stress-heatmap/road-stress-heatmap';
import { projectRoadStress } from './utils/road-stress.util';
import { validateRoadStressResponse } from './utils/drivesense.validator';

function raw(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    geohash: 'tc8yv',
    lat: 9.646,
    lng: 80.0464,
    vehicles: 5,
    trips: 34,
    roughRoadPct: 58.3,
    potholesPer100Km: 21.4,
    level: 'high',
    ...extra,
  };
}

function cellOf(i: number, vehicles = 4): RoadStressCell {
  return {
    geohash: `tc8y${'bcdefghjkmnp'[i % 12]}`,
    lat: 9.6 + (i % 12) / 100,
    lng: 80.0,
    vehicles,
    trips: vehicles,
    roughRoadPct: i * 3,
    potholesPer100Km: 1,
    level: 'low',
  };
}

describe('DriveSense minimum aggregation guard', () => {
  it('uses a minimum of at least three vehicles', () => {
    expect(MIN_AGGREGATION_VEHICLES).toBeGreaterThanOrEqual(3);
  });

  it('excludes cells with one or two vehicles from a backend response (and keeps three)', () => {
    expect(validateRoadStressResponse([raw({ vehicles: 1, trips: 1 })])).toEqual([]);
    expect(validateRoadStressResponse([raw({ vehicles: 2, trips: 2 })])).toEqual([]);
    const kept = validateRoadStressResponse([raw({ vehicles: 3, trips: 3 })]);
    expect(kept.map((c) => c.geohash)).toEqual(['tc8yv']);
    const mixed = validateRoadStressResponse([
      raw({ geohash: 'tc8yv', vehicles: 1, trips: 1 }),
      raw({ geohash: 'tc8ys', vehicles: 5, trips: 5, lat: 9.6021, lng: 80.0024, level: 'low' }),
    ]);
    expect(mixed.map((c) => c.geohash)).toEqual(['tc8ys']);
  });

  it('also refuses to project below-minimum cells (defence in depth)', () => {
    const view = projectRoadStress([cellOf(1, 2), cellOf(2, 1), cellOf(3, 3)], 'all');
    expect(view.cells.length).toBe(1);
    expect(view.points.length).toBe(1);
  });
});

describe('RoadStressHeatmap map and top areas', () => {
  const loads: number[] = [];

  beforeEach(async () => {
    loads.length = 0;
    await TestBed.configureTestingModule({
      imports: [RoadStressHeatmap],
      providers: [{ provide: MAPLIBRE_LOADER, useValue: async () => { loads.push(1); throw new Error('no map in test'); } }],
    }).compileComponents();
  });

  it('shows the 3D map with an accessible table and falls back safely without WebGL', async () => {
    const fixture = TestBed.createComponent(RoadStressHeatmap);
    fixture.componentRef.setInput('view', projectRoadStress([cellOf(1), cellOf(2)], 'all'));
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-road-stress-3d-map')).toBeTruthy();
    expect(el.querySelector('svg.ds-map')).toBeNull();
    expect(el.querySelector('table.ds-table')).toBeTruthy();
    expect(el.querySelector('[data-testid="map-unavailable"]')).toBeTruthy();
    expect(el.textContent).toContain('fewer than 3 vehicles are never shown');
  });

  it('lists the 8 highest rough-road areas and the rest under a disclosure', async () => {
    const fixture = TestBed.createComponent(RoadStressHeatmap);
    const cells = Array.from({ length: 11 }, (_, i) => cellOf(i));
    fixture.componentRef.setInput('view', projectRoadStress(cells, 'all'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const topRows = el.querySelectorAll('table.ds-table[aria-describedby] tbody tr');
    expect(topRows.length).toBe(8);
    expect(el.querySelector('[data-testid="top-note"]')?.textContent).toContain('of 11');
    expect(el.querySelector('details.ds-more summary')?.textContent).toContain('other 3 areas');
    expect(topRows[0].querySelector('td:nth-of-type(4)')?.textContent).toContain('30');
  });
});
