import {
  SOS_LIST_LIMIT,
  SOS_STATUSES,
} from '../models/sos.model';
import type {
  SosHistoryEntry,
  SosRequest,
  SosStatus,
} from '../models/sos.model';

export class SosResponseError extends Error {
  constructor(readonly field: string) {
    super(`Invalid SOS response: ${field}`);
    this.name = 'SosResponseError';
  }
}

const GUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_GUID = '00000000-0000-0000-0000-000000000000';
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readGuid(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !GUID_PATTERN.test(value) ||
    value === NIL_GUID
  ) {
    throw new SosResponseError(field);
  }
  return value;
}

function readNullableGuid(value: unknown, field: string): string | null {
  return value === null ? null : readGuid(value, field);
}

function readString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new SosResponseError(field);
  }
  return value;
}

function readNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new SosResponseError(field);
  }
  return value;
}

function readNullableString(value: unknown, field: string): string | null {
  if (value === null) {
    return null;
  }
  return readString(value, field);
}

function readTimestamp(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !ISO_TIMESTAMP_PATTERN.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw new SosResponseError(field);
  }
  return value;
}

function readStatus(value: unknown, field: string): SosStatus {
  if (
    typeof value !== 'string' ||
    !(SOS_STATUSES as readonly string[]).includes(value)
  ) {
    throw new SosResponseError(field);
  }
  return value as SosStatus;
}

function readCoordinate(
  value: unknown,
  field: string,
  limit: number,
): number | null {
  if (value === null) {
    return null;
  }
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < -limit ||
    value > limit
  ) {
    throw new SosResponseError(field);
  }
  return value;
}

function validateHistoryEntry(value: unknown, index: number): SosHistoryEntry {
  const path = `history[${index}]`;
  if (!isRecord(value)) {
    throw new SosResponseError(path);
  }
  return {
    status: readStatus(value['status'], `${path}.status`),
    actorRole: readNonEmptyString(value['actorRole'], `${path}.actorRole`),
    at: readTimestamp(value['at'], `${path}.at`),
    note: readNullableString(value['note'], `${path}.note`),
  };
}

export function validateSosResponse(data: unknown): SosRequest {
  if (!isRecord(data)) {
    throw new SosResponseError('root');
  }

  const lat = readCoordinate(data['lat'], 'lat', 90);
  const lng = readCoordinate(data['lng'], 'lng', 180);
  if ((lat === null) !== (lng === null)) {
    throw new SosResponseError('coordinates');
  }

  const history = data['history'];
  if (!Array.isArray(history)) {
    throw new SosResponseError('history');
  }

  return {
    id: readGuid(data['id'], 'id'),
    customerId: readGuid(data['customerId'], 'customerId'),
    customerName: readString(data['customerName'], 'customerName'),
    customerPhone: readString(data['customerPhone'], 'customerPhone'),
    vehicleId: readNullableGuid(data['vehicleId'], 'vehicleId'),
    vehicleLabel: readNullableString(data['vehicleLabel'], 'vehicleLabel'),
    lat,
    lng,
    category: readNonEmptyString(data['category'], 'category'),
    note: readNullableString(data['note'], 'note'),
    status: readStatus(data['status'], 'status'),
    receivedAt: readTimestamp(data['receivedAt'], 'receivedAt'),
    assignedMechanicId: readNullableGuid(
      data['assignedMechanicId'],
      'assignedMechanicId',
    ),
    driveSenseContext: readNullableString(
      data['driveSenseContext'],
      'driveSenseContext',
    ),
    history: history.map(validateHistoryEntry),
  };
}

export function validateSosListResponse(
  data: unknown,
): readonly SosRequest[] {
  if (!Array.isArray(data)) {
    throw new SosResponseError('root');
  }
  if (data.length > SOS_LIST_LIMIT) {
    throw new SosResponseError('length');
  }

  const seen = new Set<string>();
  return data.map((item, index) => {
    let record: SosRequest;
    try {
      record = validateSosResponse(item);
    } catch (error) {
      throw new SosResponseError(
        `[${index}].${error instanceof SosResponseError ? error.field : 'item'}`,
      );
    }
    const key = record.id.toLowerCase();
    if (seen.has(key)) {
      throw new SosResponseError(`[${index}].id duplicate`);
    }
    seen.add(key);
    return record;
  });
}
