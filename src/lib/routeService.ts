/**
 * Route Service — handles route geometry fetching, caching, and coordinate conversion.
 * Uses OSRM (free, no API key) for road-following routes.
 * All coordinates are returned as [lng, lat] (GeoJSON / Mapbox standard).
 */

const OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving';
const MAX_WAYPOINTS_PER_CHUNK = 80;

// In-memory cache: key → [lng, lat][]
const routeCache = new Map<string, [number, number][]>();

/**
 * Detect if coordinates are [lng, lat] (GeoJSON standard) or [lat, lng].
 * For Bangladesh: lat ~20-27, lng ~88-93. If first value > 60, it's likely longitude.
 */
function isLngLatOrder(coords: number[][]): boolean {
  if (coords.length === 0) return true;
  const sample = coords[0];
  return sample[0] > 60;
}

/**
 * Parse stored GeoJSON geometry (from database) into [lng, lat][] format.
 */
export function parseStoredGeometry(geometry: any): [number, number][] | null {
  try {
    if (!geometry) return null;
    const geo = typeof geometry === 'string' ? JSON.parse(geometry) : geometry;

    let coords: number[][] | null = null;

    if (geo.type === 'LineString' && Array.isArray(geo.coordinates) && geo.coordinates.length > 1) {
      coords = geo.coordinates;
    } else if (Array.isArray(geo) && geo.length > 1 && Array.isArray(geo[0])) {
      coords = geo;
    }

    if (coords && coords.length > 1) {
      if (isLngLatOrder(coords)) {
        // Already [lng, lat] — GeoJSON standard
        return coords.map((c: number[]) => [c[0], c[1]] as [number, number]);
      } else {
        // [lat, lng] → flip to [lng, lat]
        return coords.map((c: number[]) => [c[1], c[0]] as [number, number]);
      }
    }
  } catch (e) {
    console.warn('[routeService] Failed to parse stored geometry:', e);
  }
  return null;
}

/**
 * Fetch road-following route from OSRM for a set of waypoints.
 * Returns [lng, lat][] or null on failure.
 */
export async function fetchRoadRoute(
  waypoints: Array<{ latitude: number; longitude: number }>
): Promise<[number, number][] | null> {
  if (waypoints.length < 2) return null;

  const cacheKey = waypoints.map(w => `${w.longitude.toFixed(5)},${w.latitude.toFixed(5)}`).join('|');
  if (routeCache.has(cacheKey)) {
    return routeCache.get(cacheKey)!;
  }

  try {
    if (waypoints.length <= MAX_WAYPOINTS_PER_CHUNK) {
      const result = await fetchOSRMChunk(waypoints);
      if (result) routeCache.set(cacheKey, result);
      return result;
    }

    const allCoords: [number, number][] = [];
    for (let i = 0; i < waypoints.length - 1; i += MAX_WAYPOINTS_PER_CHUNK - 1) {
      const chunk = waypoints.slice(i, i + MAX_WAYPOINTS_PER_CHUNK);
      if (chunk.length < 2) break;
      const chunkResult = await fetchOSRMChunk(chunk);
      if (!chunkResult) return null;
      if (allCoords.length > 0 && chunkResult.length > 0) chunkResult.shift();
      allCoords.push(...chunkResult);
    }

    if (allCoords.length > 0) {
      routeCache.set(cacheKey, allCoords);
      return allCoords;
    }
  } catch (e) {
    console.warn('[routeService] OSRM fetch failed:', e);
  }

  return null;
}

async function fetchOSRMChunk(
  waypoints: Array<{ latitude: number; longitude: number }>
): Promise<[number, number][] | null> {
  const coords = waypoints.map(w => `${w.longitude},${w.latitude}`).join(';');
  const url = `${OSRM_BASE}/${coords}?overview=full&geometries=geojson`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes?.[0]?.geometry?.coordinates) return null;

  // OSRM returns [lng, lat] (GeoJSON standard) — keep as-is
  return data.routes[0].geometry.coordinates as [number, number][];
}

/**
 * Get route path for display: prefers stored geometry, falls back to OSRM routing.
 * Returns [lng, lat][] coordinates.
 */
export async function getRoutePath(
  routeGeometry: any,
  stops: Array<{ latitude: number; longitude: number }>
): Promise<{ path: [number, number][]; isRoadSnapped: boolean } | null> {
  const stored = parseStoredGeometry(routeGeometry);
  if (stored && stored.length > 1) {
    return { path: stored, isRoadSnapped: true };
  }

  if (stops.length >= 2) {
    const roadPath = await fetchRoadRoute(stops);
    if (roadPath && roadPath.length > 1) {
      return { path: roadPath, isRoadSnapped: true };
    }
  }

  if (stops.length >= 2) {
    return {
      path: stops.map(s => [s.longitude, s.latitude] as [number, number]),
      isRoadSnapped: false,
    };
  }

  return null;
}

export function clearRouteCache() {
  routeCache.clear();
}

/**
 * Mapbox configuration
 */
export const MAPBOX_TOKEN = 'pk.eyJ1IjoiMjMyLTUwLTAyNCIsImEiOiJjbW1nZWtyc3EwaDMwMm9vcGdmaGwwY2s4In0.se-JiWXQQyPV_UeChSss0w';
export const MAPBOX_STYLE = 'mapbox://styles/mapbox/streets-v12';

/**
 * Default map center (Dhaka, Bangladesh) — [lng, lat]
 */
export const DEFAULT_CENTER: [number, number] = [90.4125, 23.8103];
export const DEFAULT_ZOOM = 14;
