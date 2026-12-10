import { TestBed } from '@angular/core/testing';

import type { RoadStressCell } from '../../models/drivesense.model';
import { cellFootprint, geohashBounds } from '../../utils/geohash.util';
import { MAPLIBRE_LOADER, RoadStress3dMap } from './road-stress-3d-map';

const CELLS: readonly RoadStressCell[] = [
  { geohash: 'tc8yv', lat: 9.646, lng: 80.0464, vehicles: 5, trips: 34, roughRoadPct: 58.3, potholesPer100Km: 21.4, level: 'high' },
];

describe('geohash footprint', () => {
  it('decodes a 5-character geohash into its ~5 km cell around the centre', () => {
    const box = geohashBounds('tc8yv')!;
    expect(box.west).toBeLessThan(80.0464);
    expect(box.east).toBeGreaterThan(80.0464);
    expect(box.south).toBeLessThan(9.646);
    expect(box.north).toBeGreaterThan(9.646);
    expect(box.east - box.west).toBeCloseTo(0.0439, 3);
    expect(box.north - box.south).toBeCloseTo(0.0439, 3);
  });

  it('rejects invalid hashes and falls back to a square around the centre', () => {
    expect(geohashBounds('tc8ya')).toBeNull();
    const box = cellFootprint({ geohash: 'bad!', lat: 9.6, lng: 80 });
    expect(box.west).toBeCloseTo(79.98, 5);
    expect(box.north).toBeCloseTo(9.62, 5);
  });

  it('shrinks the footprint by the inset so columns keep a gap', () => {
    const full = cellFootprint(CELLS[0]);
    const inset = cellFootprint(CELLS[0], 0.1);
    expect(inset.west).toBeGreaterThan(full.west);
    expect(inset.east).toBeLessThan(full.east);
  });
});

describe('RoadStress3dMap', () => {
  it('shows a safe fallback without WebGL and never loads MapLibre', async () => {
    const loads: number[] = [];
    await TestBed.configureTestingModule({
      imports: [RoadStress3dMap],
      providers: [{ provide: MAPLIBRE_LOADER, useValue: async () => { loads.push(1); throw new Error('no map in test'); } }],
    }).compileComponents();

    const fixture = TestBed.createComponent(RoadStress3dMap);
    fixture.componentRef.setInput('cells', CELLS);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="map-unavailable"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="ds3d-toggle"]')).toBeNull();
    expect(loads).toEqual([]);
  });
});
