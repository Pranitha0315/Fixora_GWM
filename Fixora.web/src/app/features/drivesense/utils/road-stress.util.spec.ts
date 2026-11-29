import { projectRoadStress } from './road-stress.util';
import type { RoadStressCell } from '../models/drivesense.model';

function cell(
  overrides: Partial<RoadStressCell> = {},
): RoadStressCell {
  return {
    geohash: 'tc8yv',
    lat: 9.646,
    lng: 80.0464,
    vehicles: 5,
    trips: 34,
    roughRoadPct: 58.3,
    potholesPer100Km: 21.4,
    level: 'high',
    ...overrides,
  };
}

describe('Road-stress projection', () => {
  const cells = [
    cell({
      geohash: 'tc8yv',
      lat: 9.646,
      lng: 80.0464,
      vehicles: 5,
      trips: 34,
      level: 'high',
    }),
    cell({
      geohash: 'tc8ys',
      lat: 9.6021,
      lng: 80.0024,
      vehicles: 4,
      trips: 8,
      roughRoadPct: 10,
      potholesPer100Km: 1,
      level: 'low',
    }),
    cell({
      geohash: 'tc8zr',
      lat: 9.7339,
      lng: 80.1343,
      vehicles: 6,
      trips: 15,
      roughRoadPct: 35,
      potholesPer100Km: 12,
      level: 'medium',
    }),
  ];

  it('projects all validated backend cells without inventing client-side thresholds', () => {
    const view = projectRoadStress(cells, 'all');

    expect(view.totalCount).toBe(3);
    expect(view.cells.map(item => item.geohash)).toEqual([
      'tc8yv',
      'tc8ys',
      'tc8zr',
    ]);
    expect(view.points).toHaveLength(3);
    expect(view.omittedCount).toBe(0);
    expect(view.points.every(point => !point.label.includes('customer'))).toBe(
      true,
    );
  });

  it('keeps point coordinates identical across stress level filters', () => {
    const allView = projectRoadStress(cells, 'all');
    const highView = projectRoadStress(cells, 'high');
    const lowView = projectRoadStress(cells, 'low');
    const mediumView = projectRoadStress(cells, 'medium');

    const byGeohash = new Map(
      allView.points.map(point => [point.geohash, { x: point.x, y: point.y }]),
    );

    expect(highView.points).toHaveLength(1);
    expect(highView.omittedCount).toBe(2);
    expect({ x: highView.points[0].x, y: highView.points[0].y }).toEqual(
      byGeohash.get('tc8yv'),
    );

    expect(lowView.points).toHaveLength(1);
    expect({ x: lowView.points[0].x, y: lowView.points[0].y }).toEqual(
      byGeohash.get('tc8ys'),
    );

    expect(mediumView.points).toHaveLength(1);
    expect({ x: mediumView.points[0].x, y: mediumView.points[0].y }).toEqual(
      byGeohash.get('tc8zr'),
    );
  });

  it('centers a single area inside the map canvas', () => {
    const view = projectRoadStress([cell()], 'all');

    expect(view.points[0].x).toBe(320);
    expect(view.points[0].y).toBe(160);
    expect(view.points[0].label).toContain('5 vehicles');
  });
});
