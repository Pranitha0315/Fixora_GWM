import {
  DriveSenseRequestError,
  DriveSenseResponseError,
  MAX_ROAD_STRESS_CELLS,
} from '../models/drivesense.model';
import {
  assertRoadStressWindow,
  validateRoadStressResponse,
} from './drivesense.validator';

const VEHICLE_ID = '44444444-4444-4444-8444-444444444444';

function cell(extra: Record<string, unknown> = {}): Record<string, unknown> {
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

describe('DriveSense response validation', () => {
  it('accepts coarse road-stress cells and normalizes geohash to lowercase', () => {
    const cells = validateRoadStressResponse([cell({ geohash: 'TC8YV' })]);

    expect(cells).toHaveLength(1);
    expect(cells[0].geohash).toBe('tc8yv');
    expect(cells[0].level).toBe('high');
  });

  it('rejects precise geohashes longer than 5 characters', () => {
    expect(() =>
      validateRoadStressResponse([cell({ geohash: 'tc8yvp' })]),
    ).toThrow(DriveSenseResponseError);
    expect(() =>
      validateRoadStressResponse([cell({ geohash: 'tc8yvp123456' })]),
    ).toThrow(DriveSenseResponseError);
  });

  it('rejects raw GPS precision coordinates with more than 4 decimal places', () => {
    expect(() =>
      validateRoadStressResponse([cell({ lat: 9.64601 })]),
    ).toThrow(DriveSenseResponseError);
    expect(() =>
      validateRoadStressResponse([cell({ lng: 80.04645 })]),
    ).toThrow(DriveSenseResponseError);
  });

  it('rejects coordinates outside the decoded geohash bounding box', () => {
    expect(() =>
      validateRoadStressResponse([cell({ lat: 10.5, lng: 80.0464 })]),
    ).toThrow(DriveSenseResponseError);
    expect(() =>
      validateRoadStressResponse([cell({ lat: 9.646, lng: 81.2 })]),
    ).toThrow(DriveSenseResponseError);
  });

  it('rejects duplicate geohash cells (case-insensitive)', () => {
    expect(() =>
      validateRoadStressResponse([
        cell({ geohash: 'tc8yv' }),
        cell({ geohash: 'TC8YV' }),
      ]),
    ).toThrow(DriveSenseResponseError);
  });

  it('rejects oversized road-stress payloads above MAX_ROAD_STRESS_CELLS', () => {
    const oversized = Array.from({ length: MAX_ROAD_STRESS_CELLS + 1 }, () =>
      cell(),
    );

    expect(() => validateRoadStressResponse(oversized)).toThrow(
      DriveSenseResponseError,
    );
  });

  it('rejects cells where trips is less than vehicles or non-integer counts', () => {
    expect(() =>
      validateRoadStressResponse([cell({ vehicles: 5, trips: 4 })]),
    ).toThrow(DriveSenseResponseError);
    expect(() =>
      validateRoadStressResponse([cell({ vehicles: 0, trips: 1 })]),
    ).toThrow(DriveSenseResponseError);
    expect(() =>
      validateRoadStressResponse([cell({ vehicles: 3.5 })]),
    ).toThrow(DriveSenseResponseError);
  });

  it('rejects identity fields, trace fields, extra keys, and duplicate case-variant keys', () => {
    expect(() =>
      validateRoadStressResponse([cell({ customerId: VEHICLE_ID })]),
    ).toThrow(DriveSenseResponseError);
    expect(() =>
      validateRoadStressResponse([cell({ vehicleId: VEHICLE_ID })]),
    ).toThrow(DriveSenseResponseError);
    expect(() =>
      validateRoadStressResponse([cell({ segmentGeohashes: ['tc8yv'] })]),
    ).toThrow(DriveSenseResponseError);
    expect(() =>
      validateRoadStressResponse([
        {
          geohash: 'tc8yv',
          GEOHASH: 'tc8yv',
          lat: 9.646,
          lng: 80.0464,
          vehicles: 5,
          trips: 34,
          roughRoadPct: 58.3,
          potholesPer100Km: 21.4,
        },
      ]),
    ).toThrow(DriveSenseResponseError);
  });

  it('allows only the 7, 30 and 90 day windows', () => {
    expect(assertRoadStressWindow(7)).toBe(7);
    expect(assertRoadStressWindow(30)).toBe(30);
    expect(assertRoadStressWindow(90)).toBe(90);
    expect(() => assertRoadStressWindow(14)).toThrow(DriveSenseRequestError);
    expect(() => assertRoadStressWindow(365)).toThrow(DriveSenseRequestError);
  });
});
