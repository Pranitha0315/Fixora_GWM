import type { SosStatus } from '../models/sos.model';

const HAS_ZONE = /(Z|[+-]\d{2}:\d{2})$/;

/**
 * The backend serializes `DateTime` values that are stored as UTC. Values
 * without a zone designator are therefore interpreted as UTC, never local.
 */
export function parseSosTimestamp(value: string): number {
  return Date.parse(HAS_ZONE.test(value) ? value : `${value}Z`);
}

export function formatSosTimestamp(value: string): string {
  const ms = parseSosTimestamp(value);
  if (!Number.isFinite(ms)) {
    return 'Unknown time';
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

export function formatSosCoordinates(
  lat: number | null,
  lng: number | null,
): string | null {
  if (lat === null || lng === null) {
    return null;
  }
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export type SosBadgeTone =
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'neutral';

export function sosStatusTone(status: SosStatus): SosBadgeTone {
  switch (status) {
    case 'Received':
      return 'danger';
    case 'Acknowledged':
      return 'warning';
    case 'Dispatched':
    case 'OnSite':
      return 'info';
    case 'Resolved':
      return 'success';
    default:
      return 'neutral';
  }
}
