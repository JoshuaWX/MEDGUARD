import geo from './nigeria-adm1.json' with { type: 'json' };

type Ring = number[][];
type Polygon = Ring[];

interface StateShape {
  name: string;
  polygons: Polygon[];
}

const STATE_NAMES: Record<string, string> = {
  'Abuja Federal Capital Territory': 'Federal Capital Territory',
};

function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersects = yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lng: number, lat: number, polygon: Polygon): boolean {
  if (!polygon.length || !pointInRing(lng, lat, polygon[0])) return false;
  // Remaining rings are holes.
  for (let i = 1; i < polygon.length; i++) {
    if (pointInRing(lng, lat, polygon[i])) return false;
  }
  return true;
}

/** Deterministic offline state lookup for Nigeria; avoids external geocoder outages. */
export function detectNigerianState(latitude: number, longitude: number): string | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const { bounds } = geo;
  if (longitude < bounds.minX || longitude > bounds.maxX || latitude < bounds.minY || latitude > bounds.maxY) {
    return null;
  }
  for (const state of geo.states as StateShape[]) {
    for (const polygon of state.polygons) {
      if (pointInPolygon(longitude, latitude, polygon)) {
        return STATE_NAMES[state.name] ?? state.name;
      }
    }
  }
  return null;
}
