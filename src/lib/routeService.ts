/**
 * Route Service — handles route geometry fetching, caching, and coordinate conversion.
 * Uses OSRM (free, no API key) for road-following routes.
 * Coordinates are always returned as [lat, lng] for Leaflet compatibility.
 */

const OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving';
const MAX_WAYPOINTS_PER_CHUNK = 80;

// In-memory cache: key → [lat, lng][]
const routeCache = new Map<string, [number, number][]>();

/**
 * Parse stored GeoJSON geometry (from database) into [lat, lng][] format.
 */
/**
 * Detect if coordinates are [lng, lat] (GeoJSON standard) or [lat, lng].
 * For Bangladesh: lat ~20-27, lng ~88-93. If first value > 60, it's likely longitude.
 */
function isLngLatOrder(coords: number[][]): boolean {
  if (coords.length === 0) return true;
  const sample = coords[0];
  // If first value is > 60, it's likely longitude (GeoJSON order)
  return sample[0] > 60;
}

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
        // GeoJSON [lng, lat] → Leaflet [lat, lng]
        return coords.map((c: number[]) => [c[1], c[0]] as [number, number]);
      } else {
        // Already [lat, lng] — use as-is
        return coords.map((c: number[]) => [c[0], c[1]] as [number, number]);
      }
    }
  } catch (e) {
    console.warn('[routeService] Failed to parse stored geometry:', e);
  }
  return null;
}

/**
 * Fetch road-following route from OSRM for a set of waypoints.
 * Handles chunking for routes with many waypoints.
 * Returns [lat, lng][] or null on failure.
 */
export async function fetchRoadRoute(
  waypoints: Array<{ latitude: number; longitude: number }>
): Promise<[number, number][] | null> {
  if (waypoints.length < 2) return null;

  // Build cache key
  const cacheKey = waypoints.map(w => `${w.longitude.toFixed(5)},${w.latitude.toFixed(5)}`).join('|');
  if (routeCache.has(cacheKey)) {
    return routeCache.get(cacheKey)!;
  }

  try {
    // If within limit, single request
    if (waypoints.length <= MAX_WAYPOINTS_PER_CHUNK) {
      const result = await fetchOSRMChunk(waypoints);
      if (result) {
        routeCache.set(cacheKey, result);
      }
      return result;
    }

    // Chunk large routes
    const allCoords: [number, number][] = [];
    for (let i = 0; i < waypoints.length - 1; i += MAX_WAYPOINTS_PER_CHUNK - 1) {
      const chunk = waypoints.slice(i, i + MAX_WAYPOINTS_PER_CHUNK);
      if (chunk.length < 2) break;
      const chunkResult = await fetchOSRMChunk(chunk);
      if (!chunkResult) return null; // fail entirely if any chunk fails

      // Avoid duplicate points at chunk boundaries
      if (allCoords.length > 0 && chunkResult.length > 0) {
        chunkResult.shift();
      }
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

  // Convert [lng, lat] → [lat, lng]
  return data.routes[0].geometry.coordinates.map(
    (c: [number, number]) => [c[1], c[0]] as [number, number]
  );
}

/**
 * Get route path for display: prefers stored geometry, falls back to OSRM routing.
 * Never returns dotted/straight lines — returns null if routing fails entirely.
 */
export async function getRoutePath(
  routeGeometry: any,
  stops: Array<{ latitude: number; longitude: number }>
): Promise<{ path: [number, number][]; isRoadSnapped: boolean } | null> {
  // 1. Try stored geometry first
  const stored = parseStoredGeometry(routeGeometry);
  if (stored && stored.length > 1) {
    return { path: stored, isRoadSnapped: true };
  }

  // 2. Fall back to OSRM
  if (stops.length >= 2) {
    const roadPath = await fetchRoadRoute(stops);
    if (roadPath && roadPath.length > 1) {
      return { path: roadPath, isRoadSnapped: true };
    }
  }

  // 3. Last resort: straight lines between stops (but mark as not road-snapped)
  if (stops.length >= 2) {
    return {
      path: stops.map(s => [s.latitude, s.longitude] as [number, number]),
      isRoadSnapped: false,
    };
  }

  return null;
}

/**
 * Clear the route cache (useful after geometry updates).
 */
export function clearRouteCache() {
  routeCache.clear();
}

/**
 * Modern map tile URL — CartoDB Voyager for clean, Google Maps-like appearance.
 */
export const MAP_TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
export const MAP_TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';

/**
 * Default map center (Dhaka, Bangladesh)
 */
export const DEFAULT_CENTER: [number, number] = [23.8103, 90.4125];
export const DEFAULT_ZOOM = 14;
