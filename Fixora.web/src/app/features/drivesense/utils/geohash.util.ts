const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export interface CellBox {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

/** Bounding box of a geohash cell, or null when the hash is not valid base32. */
export function geohashBounds(hash: string): CellBox | null {
  let even = true;
  let west = -180;
  let east = 180;
  let south = -90;
  let north = 90;

  for (const ch of hash.toLowerCase()) {
    const idx = BASE32.indexOf(ch);
    if (idx < 0) {
      return null;
    }
    for (let bit = 4; bit >= 0; bit--) {
      const on = (idx >> bit) & 1;
      if (even) {
        const mid = (west + east) / 2;
        if (on) west = mid;
        else east = mid;
      } else {
        const mid = (south + north) / 2;
        if (on) south = mid;
        else north = mid;
      }
      even = !even;
    }
  }
  return hash.length > 0 ? { west, south, east, north } : null;
}

/**
 * Footprint drawn for an aggregated area: its geohash cell (about 5 km for 5
 * characters), shrunk by `inset` (0..0.4 of the size) so neighbouring columns
 * have a gap. Falls back to a ~4.4 km square around the centre.
 */
export function cellFootprint(
  cell: { readonly geohash: string; readonly lat: number; readonly lng: number },
  inset = 0,
): CellBox {
  const box = geohashBounds(cell.geohash) ?? {
    west: cell.lng - 0.02,
    east: cell.lng + 0.02,
    south: cell.lat - 0.02,
    north: cell.lat + 0.02,
  };
  const k = Math.min(Math.max(inset, 0), 0.4) / 2;
  const dx = (box.east - box.west) * k;
  const dy = (box.north - box.south) * k;
  return { west: box.west + dx, east: box.east - dx, south: box.south + dy, north: box.north - dy };
}
