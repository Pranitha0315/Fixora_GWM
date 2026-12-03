import {
  DriveSenseRequestError,
  DriveSenseResponseError,
  MAX_ROAD_STRESS_CELLS,
  MIN_AGGREGATION_VEHICLES,
  ROAD_STRESS_LEVELS,
  ROAD_STRESS_WINDOWS,
} from '../models/drivesense.model';
import type {
  RoadStressCell,
  RoadStressLevel,
  RoadStressWindow,
} from '../models/drivesense.model';

const GEOHASH_BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';
const COARSE_GEOHASH_PATTERN = /^[0-9b-hjkmnp-z]{1,5}$/i;
const COARSE_COORD_SCALE = 10_000;
const COARSE_COORD_EPSILON = 1e-6;
const GEOHASH_BOX_MARGIN = 1e-4;

const CELL_KEYS = [
  'geohash',
  'lat',
  'lng',
  'vehicles',
  'trips',
  'roughRoadPct',
  'potholesPer100Km',
  'level',
] as const;

const IDENTITY_KEYS = new Set([
  'customerid',
  'customername',
  'driverid',
  'drivername',
  'vehicleid',
  'registration',
  'registrationno',
  'phone',
  'email',
  'name',
  'tripid',
  'vehiclelabel',
  'segmentgeohashes',
  'segmentgeohashescsv',
]);

interface GeohashBounds {
  readonly latMin: number;
  readonly latMax: number;
  readonly lngMin: number;
  readonly lngMax: number;
}

export function assertRoadStressWindow(days: number): RoadStressWindow {
  if (ROAD_STRESS_WINDOWS.includes(days as RoadStressWindow)) {
    return days as RoadStressWindow;
  }

  throw new DriveSenseRequestError('days');
}

export function validateRoadStressResponse(
  body: unknown,
): readonly RoadStressCell[] {
  if (!Array.isArray(body)) {
    throw new DriveSenseResponseError('roadStress');
  }

  if (body.length > MAX_ROAD_STRESS_CELLS) {
    throw new DriveSenseResponseError('roadStress.length');
  }

  const seenGeohashes = new Set<string>();
  const cells: RoadStressCell[] = [];

  for (let index = 0; index < body.length; index++) {
    const cell = validateCell(body[index], index);

    if (seenGeohashes.has(cell.geohash)) {
      throw new DriveSenseResponseError(`roadStress[${index}].geohash`);
    }

    seenGeohashes.add(cell.geohash);

    // Privacy: areas below the minimum vehicle count are excluded, never displayed.
    if (cell.vehicles >= MIN_AGGREGATION_VEHICLES) {
      cells.push(cell);
    }
  }

  return cells;
}

function validateCell(body: unknown, index: number): RoadStressCell {
  const field = `roadStress[${index}]`;
  const record = requireExactKeys(body, CELL_KEYS, field);
  const level = readString(record, 'level', `${field}.level`);

  if (!isLevel(level)) {
    throw new DriveSenseResponseError(`${field}.level`);
  }

  const rawGeohash = readString(record, 'geohash', `${field}.geohash`);

  if (!COARSE_GEOHASH_PATTERN.test(rawGeohash)) {
    throw new DriveSenseResponseError(`${field}.geohash`);
  }

  const geohash = rawGeohash.toLowerCase();
  const bounds = decodeGeohashBounds(geohash);

  if (!bounds) {
    throw new DriveSenseResponseError(`${field}.geohash`);
  }

  const lat = readCoarseCoordinate(record, 'lat', -90, 90, `${field}.lat`);
  const lng = readCoarseCoordinate(record, 'lng', -180, 180, `${field}.lng`);

  if (
    lat < bounds.latMin - GEOHASH_BOX_MARGIN ||
    lat > bounds.latMax + GEOHASH_BOX_MARGIN
  ) {
    throw new DriveSenseResponseError(`${field}.lat`);
  }

  if (
    lng < bounds.lngMin - GEOHASH_BOX_MARGIN ||
    lng > bounds.lngMax + GEOHASH_BOX_MARGIN
  ) {
    throw new DriveSenseResponseError(`${field}.lng`);
  }

  const vehicles = readInteger(
    record,
    'vehicles',
    1,
    1_000_000,
    `${field}.vehicles`,
  );
  const trips = readInteger(
    record,
    'trips',
    vehicles,
    10_000_000,
    `${field}.trips`,
  );

  return {
    geohash,
    lat,
    lng,
    vehicles,
    trips,
    roughRoadPct: readUnitPercent(
      record,
      'roughRoadPct',
      `${field}.roughRoadPct`,
    ),
    potholesPer100Km: readRange(
      record,
      'potholesPer100Km',
      0,
      1_000_000,
      `${field}.potholesPer100Km`,
    ),
    level,
  };
}

function decodeGeohashBounds(geohash: string): GeohashBounds | null {
  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;
  let even = true;

  for (const ch of geohash) {
    const idx = GEOHASH_BASE32.indexOf(ch);

    if (idx < 0) {
      return null;
    }

    for (let bit = 4; bit >= 0; bit--) {
      const on = ((idx >> bit) & 1) === 1;

      if (even) {
        const mid = (lngMin + lngMax) / 2;
        if (on) {
          lngMin = mid;
        } else {
          lngMax = mid;
        }
      } else {
        const mid = (latMin + latMax) / 2;
        if (on) {
          latMin = mid;
        } else {
          latMax = mid;
        }
      }

      even = !even;
    }
  }

  return { latMin, latMax, lngMin, lngMax };
}

function readCoarseCoordinate(
  record: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  field: string,
): number {
  const value = readRange(record, key, min, max, field);
  const scaled = value * COARSE_COORD_SCALE;

  if (Math.abs(Math.round(scaled) - scaled) >= COARSE_COORD_EPSILON) {
    throw new DriveSenseResponseError(field);
  }

  return value;
}

function requireExactKeys(
  body: unknown,
  allowed: readonly string[],
  field: string,
): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new DriveSenseResponseError(field);
  }

  const record = body as Record<string, unknown>;
  const actual = Object.keys(record);
  const allowedSet = new Set(allowed.map(key => key.toLowerCase()));
  const seen = new Set<string>();

  if (actual.length !== allowed.length) {
    throw new DriveSenseResponseError(field);
  }

  for (const key of actual) {
    const normalized = key.toLowerCase();

    if (
      IDENTITY_KEYS.has(normalized) ||
      !allowedSet.has(normalized) ||
      seen.has(normalized)
    ) {
      throw new DriveSenseResponseError(field);
    }

    seen.add(normalized);
  }

  return record;
}

function isLevel(value: string): value is RoadStressLevel {
  return ROAD_STRESS_LEVELS.includes(value as RoadStressLevel);
}

function readString(
  record: Record<string, unknown>,
  key: string,
  field: string,
): string {
  const value = readKey(record, key);

  if (typeof value !== 'string' || value.trim() === '') {
    throw new DriveSenseResponseError(field);
  }

  return value.trim();
}

function readInteger(
  record: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  field: string,
): number {
  const value = readRange(record, key, min, max, field);

  if (!Number.isInteger(value)) {
    throw new DriveSenseResponseError(field);
  }

  return value;
}

function readUnitPercent(
  record: Record<string, unknown>,
  key: string,
  field: string,
): number {
  return readRange(record, key, 0, 100, field);
}

function readRange(
  record: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  field: string,
): number {
  const value = readKey(record, key);

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new DriveSenseResponseError(field);
  }

  if (value < min || value > max) {
    throw new DriveSenseResponseError(field);
  }

  return value;
}

function readKey(
  record: Record<string, unknown>,
  key: string,
): unknown {
  if (Object.prototype.hasOwnProperty.call(record, key)) {
    return record[key];
  }

  const match = Object.keys(record).find(
    candidate => candidate.toLowerCase() === key.toLowerCase(),
  );

  return match === undefined ? undefined : record[match];
}
