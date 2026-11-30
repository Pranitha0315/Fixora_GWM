import { describe, expect, it } from 'vitest';

import {
  clampRadius,
  googleMapsDirectionsUrl,
  isValidLatLng,
  MAX_CIRCLE_RADIUS_M,
  MIN_CIRCLE_RADIUS_M,
  safeColour,
} from './geo';

describe('geo helpers', () => {
  it('accepts valid coordinates and rejects invalid ones', () => {
    expect(isValidLatLng(9.66, 80.02)).toBe(true);
    expect(isValidLatLng(-90, 180)).toBe(true);
    for (const [a, b] of [[91, 0], [0, 181], [NaN, 1], [1, Infinity], ['9', 80], [null, 80], [undefined, undefined]]) {
      expect(isValidLatLng(a, b)).toBe(false);
    }
  });

  it('only lets plain hex colours through', () => {
    expect(safeColour('#e5393b')).toBe('#e5393b');
    expect(safeColour('red; background:url(x)')).toBe('#8a8f98');
    expect(safeColour('#fff')).toBe('#8a8f98');
    expect(safeColour(42)).toBe('#8a8f98');
  });

  it('clamps circle radius', () => {
    expect(clampRadius(1)).toBe(MIN_CIRCLE_RADIUS_M);
    expect(clampRadius(1e9)).toBe(MAX_CIRCLE_RADIUS_M);
    expect(clampRadius(NaN)).toBe(MIN_CIRCLE_RADIUS_M);
    expect(clampRadius(5000)).toBe(5000);
  });

  it('builds a Google Maps link from numbers only and refuses invalid input', () => {
    const url = googleMapsDirectionsUrl(9.6615, 80.0255);
    expect(url).toBe('https://www.google.com/maps/dir/?api=1&destination=9.661500,80.025500');
    expect(googleMapsDirectionsUrl(200, 0)).toBeNull();
    expect(googleMapsDirectionsUrl('9', '80')).toBeNull();
    expect(googleMapsDirectionsUrl(null, null)).toBeNull();
  });
});
