import { useEffect, useRef, useState, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import { MAPBOX_TOKEN, MAPBOX_STYLE, DEFAULT_ZOOM } from '@/lib/routeService';
import { getDistanceKm, calculateETA, getSeatColor } from '@/lib/types';

interface RouteWithStops {
  id: string;
  name: string;
  stops: Array<{ latitude: number; longitude: number }>;
}

interface BusWithDetails {
  id: string;
  latitude: number;
  longitude: number;
  speed: number;
  seat_status: string;
  bus_number?: string;
}

interface UseMapCameraOptions {
  mapRef: React.MutableRefObject<mapboxgl.Map | null>;
  mapContainerRef: React.RefObject<HTMLDivElement>;
  routesWithStops: RouteWithStops[];
  buses: BusWithDetails[];
  userLocation: { lat: number; lng: number } | null;
  selectedRoute: string | null;
  selectedBus: { id: string; route_id?: string; latitude: number; longitude: number } | null;
}

/**
 * Centralizes ALL camera movement decisions.
 * No other hook/effect should call map.flyTo / map.fitBounds.
 */
export function useMapCamera({
  mapRef,
  mapContainerRef,
  routesWithStops,
  buses,
  userLocation,
  selectedRoute,
  selectedBus,
}: UseMapCameraOptions) {
  const [mapLoaded, setMapLoaded] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const welcomeTriggeredRef = useRef(false);
  const prevSelectedRouteRef = useRef<string | null>(null);
  const busFitDoneRef = useRef(false);
  const userLocationRef = useRef(userLocation);
  const selectedBusRef = useRef(selectedBus);

  // Keep refs in sync
  useEffect(() => { userLocationRef.current = userLocation; }, [userLocation]);
  useEffect(() => { selectedBusRef.current = selectedBus; }, [selectedBus]);

  // ─── Initialize map ───────────────────────────────────────────
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    mapboxgl.accessToken = MAPBOX_TOKEN;
    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: MAPBOX_STYLE,
      center: [90.4125, 23.8103],
      zoom: 0.2,
      projection: 'globe' as any,
    });

    map.on('load', () => {
      map.setFog({
        color: 'rgb(40, 100, 255)',
        'high-color': 'rgb(100, 140, 255)',
        'horizon-blend': 0.2,
        'space-color': 'rgb(2, 1, 8)',
        'star-intensity': 1.0,
      } as any);

      // Slow globe rotation
      let rotationFrame: number;
      let bearing = 0;
      const spinGlobe = () => {
        if (map.getZoom() < 3) {
          bearing -= 0.15;
          map.rotateTo(bearing % 360, { duration: 0 });
          rotationFrame = requestAnimationFrame(spinGlobe);
        }
      };
      rotationFrame = requestAnimationFrame(spinGlobe);

      // Fallback: if welcome flow hasn't kicked in after 3s, zoom to Bangladesh
      setTimeout(() => {
        cancelAnimationFrame(rotationFrame);
        if (!welcomeTriggeredRef.current) {
          map.flyTo({
            center: [90.4125, 23.8103],
            zoom: DEFAULT_ZOOM,
            bearing: 0,
            pitch: 0,
            duration: 4000,
            essential: true,
            curve: 1.5,
          });
        }
      }, 3000);

      setMapLoaded(true);
    });

    map.on('style.load', () => {
      setMapLoaded(false);
      busFitDoneRef.current = false;
      setTimeout(() => setMapLoaded(true), 100);
    });

    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // ─── Welcome animation sequence ──────────────────────────────
  useEffect(() => {
    if (welcomeTriggeredRef.current) return;
    if (!mapLoaded || !mapRef.current) return;
    if (routesWithStops.length === 0) return;

    welcomeTriggeredRef.current = true;
    const map = mapRef.current;
    let dead = false;

    (async () => {
      // Step 1: Globe → regional Bangladesh
      map.flyTo({
        center: [90.4125, 23.8103],
        zoom: 7,
        bearing: 0,
        pitch: 0,
        duration: 1200,
        essential: true,
        curve: 2.0,
      });
      await new Promise(r => setTimeout(r, 1300));
      if (dead) return;

      // Step 2: fitBounds to all route stops
      const allStops = routesWithStops.flatMap(r => r.stops);
      if (allStops.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        allStops.forEach(s => bounds.extend([s.longitude, s.latitude]));
        map.fitBounds(bounds, {
          padding: { top: 120, bottom: 200, left: 50, right: 50 },
          maxZoom: 13,
          duration: 1000,
        });
        await new Promise(r => setTimeout(r, 1200));
        if (dead) return;
      }

      // Step 3: Fly to user location if available
      const loc = userLocationRef.current;
      if (loc) {
        map.flyTo({
          center: [loc.lng, loc.lat],
          zoom: 15,
          duration: 1200,
          essential: true,
          curve: 2.0,
        });
        await new Promise(r => setTimeout(r, 1400));
        if (dead) return;
      }

      setIntroDone(true);
    })();

    return () => { dead = true; };
  }, [mapLoaded, routesWithStops]);

  // ─── Route selection → fitBounds (only after intro) ──────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !introDone) return;

    const changed = prevSelectedRouteRef.current !== selectedRoute;
    prevSelectedRouteRef.current = selectedRoute;
    if (!changed || selectedBusRef.current) return;

    const routesToShow = selectedRoute
      ? routesWithStops.filter(r => r.id === selectedRoute)
      : routesWithStops;

    const allStops = routesToShow.flatMap(r => r.stops);
    if (allStops.length > 0) {
      const bounds = new mapboxgl.LngLatBounds();
      allStops.forEach(s => bounds.extend([s.longitude, s.latitude]));
      map.fitBounds(bounds, {
        padding: { top: 120, bottom: 200, left: 50, right: 50 },
        maxZoom: 14,
        duration: 800,
      });
    }
  }, [selectedRoute, mapLoaded, introDone, routesWithStops]);

  // ─── Bus selection → fitBounds ───────────────────────────────
  useEffect(() => {
    if (!selectedBus || !mapLoaded) return;
    const map = mapRef.current;
    if (!map || !selectedBus.route_id) return;

    const route = routesWithStops.find(r => r.id === selectedBus.route_id);
    if (route && route.stops.length > 0) {
      const bounds = new mapboxgl.LngLatBounds();
      route.stops.forEach(s => bounds.extend([s.longitude, s.latitude]));
      bounds.extend([selectedBus.longitude, selectedBus.latitude]);
      setTimeout(() => {
        map.fitBounds(bounds, {
          padding: { top: 80, bottom: 360, left: 60, right: 60 },
          maxZoom: 14,
          duration: 900,
        });
      }, 100);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBus?.id, mapLoaded]);

  // ─── Initial bus fitBounds (after intro) ─────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !introDone || busFitDoneRef.current) return;
    if (buses.length === 0) return;

    busFitDoneRef.current = true;
    const bounds = new mapboxgl.LngLatBounds();
    buses.forEach(b => bounds.extend([b.longitude, b.latitude]));
    routesWithStops.forEach(r => r.stops.forEach(s => bounds.extend([s.longitude, s.latitude])));
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, { padding: { top: 120, bottom: 200, left: 50, right: 50 }, maxZoom: 14 });
    }
  }, [buses, mapLoaded, introDone, routesWithStops]);

  // ─── Fly to location helper ──────────────────────────────────
  const flyToLocation = useCallback((lng: number, lat: number, zoom = 16) => {
    mapRef.current?.flyTo({ center: [lng, lat], zoom, duration: 800, essential: true });
  }, []);

  const flyToBounds = useCallback((bounds: mapboxgl.LngLatBounds, padding?: any) => {
    mapRef.current?.fitBounds(bounds, { padding: padding || 80, maxZoom: 15 });
  }, []);

  return {
    mapLoaded,
    introDone,
    setIntroDone,
    flyToLocation,
    flyToBounds,
    busFitDoneRef,
  };
}
