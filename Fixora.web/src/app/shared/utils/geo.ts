/** Geographic helpers shared by the map component, the SOS board and DriveSense. */

export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

export function isValidLatLng(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

/** Only plain #rrggbb colours reach the DOM; anything else falls back to grey. */
export function safeColour(value: unknown, fallback = '#8a8f98'): string {
  return typeof value === 'string' && HEX_COLOUR.test(value) ? value : fallback;
}

export const MIN_CIRCLE_RADIUS_M = 200;
export const MAX_CIRCLE_RADIUS_M = 20_000;

export function clampRadius(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : MIN_CIRCLE_RADIUS_M;
  return Math.min(MAX_CIRCLE_RADIUS_M, Math.max(MIN_CIRCLE_RADIUS_M, n));
}

/**
 * Google Maps directions link built only from validated numeric coordinates.
 * It contains no names, phone numbers or identifiers. Returns null when the
 * coordinates are not valid. The link must only be opened by an explicit click.
 */
export function googleMapsDirectionsUrl(lat: unknown, lng: unknown): string | null {
  if (!isValidLatLng(lat, lng)) {
    return null;
  }
  const la = (lat as number).toFixed(6);
  const lo = (lng as number).toFixed(6);
  return `https://www.google.com/maps/dir/?api=1&destination=${la},${lo}`;
}
