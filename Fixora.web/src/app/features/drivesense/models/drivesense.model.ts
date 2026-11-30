/**
 * Manager DriveSense read models.
 *
 * Verified backend contracts (Fixora.SharedBackend):
 * - GET api/v1/manager/drivesense/road-stress?days={7|30|90}
 *   → RoadStressCellDto[] (DriveSenseAnalyticsController, policy Staff).
 *   Cells are aggregated coarse geohash centres (<= 5 chars, server-rounded
 *   to 4 decimal places) with server-enforced HeatmapMinVehicles privacy
 *   filtering. Customer, vehicle, and trip identifiers are excluded.
 *
 * Missing backend contract (FX13-D08-NAR-1):
 * - There is no authoritative backend fleet aggregate endpoint for DriveSense
 *   score/wear charts. Individual vehicle hints
 *   (GET api/v1/manager/customers/vehicles/{vehicleId}/drivesense) are
 *   intentionally NOT retrieved to prevent individual telemetry disclosure
 *   and incomplete job-list approximations.
 */

export const MAX_ROAD_STRESS_CELLS = 1000;

/**
 * Privacy guard (frontend, defence in depth): an area is only displayed when at
 * least this many different vehicles drove there. The backend enforces its own
 * configurable minimum (default 3); the web app never shows less than this.
 */
export const MIN_AGGREGATION_VEHICLES = 3;

export const ROAD_STRESS_WINDOWS = [7, 30, 90] as const;

export type RoadStressWindow = (typeof ROAD_STRESS_WINDOWS)[number];

export const ROAD_STRESS_LEVELS = ['low', 'medium', 'high'] as const;

export type RoadStressLevel = (typeof ROAD_STRESS_LEVELS)[number];

export const LEVEL_FILTERS = ['all', ...ROAD_STRESS_LEVELS] as const;

export type LevelFilter = (typeof LEVEL_FILTERS)[number];

export interface RoadStressCell {
  readonly geohash: string;
  readonly lat: number;
  readonly lng: number;
  readonly vehicles: number;
  readonly trips: number;
  readonly roughRoadPct: number;
  readonly potholesPer100Km: number;
  readonly level: RoadStressLevel;
}

export interface HeatmapPoint {
  readonly geohash: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly level: RoadStressLevel;
  readonly label: string;
}

export interface AggregateAnalyticsUnavailable {
  readonly title: string;
  readonly summary: string;
  readonly backendDependency: string;
}

export interface DriveSenseErrorResolution {
  readonly kind: DriveSenseErrorKind;
  readonly message: string;
  readonly requiresSignIn: boolean;
}

export type DriveSenseErrorKind =
  | 'invalid-request'
  | 'invalid-response'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'conflict'
  | 'validation-error'
  | 'rate-limited'
  | 'network-failure'
  | 'server-failure'
  | 'not-configured'
  | 'unknown';

export class DriveSenseRequestError extends Error {
  constructor(readonly field: string) {
    super('DriveSense request was not valid');
    this.name = 'DriveSenseRequestError';
  }
}

export class DriveSenseResponseError extends Error {
  constructor(readonly field: string) {
    super('DriveSense response did not match the contract');
    this.name = 'DriveSenseResponseError';
  }
}
