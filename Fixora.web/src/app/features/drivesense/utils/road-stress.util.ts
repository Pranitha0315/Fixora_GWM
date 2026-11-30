import { MIN_AGGREGATION_VEHICLES } from '../models/drivesense.model';
import type {
  HeatmapPoint,
  LevelFilter,
  RoadStressCell,
} from '../models/drivesense.model';

const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 320;
const PADDING = 28;

export interface RoadStressView {
  readonly totalCount: number;
  readonly cells: readonly RoadStressCell[];
  readonly points: readonly HeatmapPoint[];
  readonly omittedCount: number;
}

interface ProjectionBounds {
  readonly minLat: number;
  readonly maxLat: number;
  readonly minLng: number;
  readonly maxLng: number;
}

/**
 * Projects validated backend road-stress cells onto SVG coordinates.
 *
 * Projection bounds are derived from the full unfiltered cell set for the
 * active time window so filtering by stress level keeps point positions stable.
 */
export function projectRoadStress(
  cells: readonly RoadStressCell[],
  level: LevelFilter,
): RoadStressView {
  const bounds = computeBounds(cells);
  const visible = cells.filter(
    cell =>
      cell.vehicles >= MIN_AGGREGATION_VEHICLES &&
      (level === 'all' || cell.level === level),
  );

  return {
    totalCount: cells.length,
    cells: visible,
    points: bounds ? toHeatmapPoints(visible, bounds) : [],
    omittedCount: cells.length - visible.length,
  };
}

export function toHeatmapPoints(
  cells: readonly RoadStressCell[],
  bounds?: ProjectionBounds,
): readonly HeatmapPoint[] {
  if (cells.length === 0) {
    return [];
  }

  const effectiveBounds = bounds ?? computeBounds(cells);

  if (!effectiveBounds) {
    return [];
  }

  const { minLat, maxLat, minLng, maxLng } = effectiveBounds;
  const latSpan = maxLat - minLat;
  const lngSpan = maxLng - minLng;
  const width = VIEW_WIDTH - PADDING * 2;
  const height = VIEW_HEIGHT - PADDING * 2;

  return cells.map(cell => ({
    geohash: cell.geohash,
    x: round1(
      lngSpan === 0
        ? PADDING + width / 2
        : PADDING + ((cell.lng - minLng) / lngSpan) * width,
    ),
    y: round1(
      latSpan === 0
        ? PADDING + height / 2
        : PADDING + ((maxLat - cell.lat) / latSpan) * height,
    ),
    r: 12 + Math.min(cell.vehicles, 12),
    level: cell.level,
    label:
      `Area ${cell.geohash}: ${cell.level} road stress, ${cell.vehicles} vehicles, ` +
      `${cell.trips} trips, ${cell.roughRoadPct}% rough road, ` +
      `${cell.potholesPer100Km} potholes per 100 km`,
  }));
}

function computeBounds(
  cells: readonly RoadStressCell[],
): ProjectionBounds | null {
  if (cells.length === 0) {
    return null;
  }

  const lats = cells.map(cell => cell.lat);
  const lngs = cells.map(cell => cell.lng);

  return {
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats),
    minLng: Math.min(...lngs),
    maxLng: Math.max(...lngs),
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
