import { useEffect, useState, useRef, useMemo } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from '@/hooks/useLocation';
import { motion, AnimatePresence } from 'framer-motion';
import { Bus, Clock, Users, Navigation, LogOut, Bell, X, Star, MapPin, Gauge, Search, ArrowRight, Locate, Route } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getSeatColor, getSeatLabel, calculateETA, getDistanceKm, type BusLocation } from '@/lib/types';
import {
  getRoutePath,
  parseStoredGeometry,
  MAPBOX_TOKEN,
  MAPBOX_STYLE,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  clearRouteCache,
  fetchRoadRoute,
} from '@/lib/routeService';

interface BusWithDetails extends BusLocation {
  bus_number?: string;
  route_name?: string;
  capacity?: number;
  driver_name?: string;
}

interface RouteWithStops {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  route_geometry: any | null;
  stops: Array<{
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    stop_order: number;
  }>;
}

function getSpeedColor(speed: number | null): { color: string; label: string } {
  const s = speed ?? 0;
  if (s >= 30) return { color: '#22c55e', label: 'Smooth' };
  if (s >= 10) return { color: '#eab308', label: 'Moderate' };
  return { color: '#ef4444', label: s === 0 ? 'Stopped' : 'Slow' };
}

function createBusMarkerEl(seatStatus: string, speed: number | null = null, _busNumber?: string): HTMLDivElement {
  const seatColorName = getSeatColor(seatStatus);
  const seatColors: Record<string, string> = { green: '#22c55e', yellow: '#eab308', red: '#ef4444' };
  const seatC = seatColors[seatColorName];
  const { color: speedC, label: speedLabel } = getSpeedColor(speed);

  const el = document.createElement('div');
  el.style.cursor = 'pointer';
  el.innerHTML = `
    <div style="position:relative;width:48px;height:64px;">
      <div style="position:absolute;top:10px;left:2px;width:44px;height:44px;">
        <div style="position:absolute;inset:-4px;border-radius:50%;background:${seatC}20;animation:bus-pulse 2s ease-in-out infinite;"></div>
        <div style="width:44px;height:44px;border-radius:50%;background:white;box-shadow:0 4px 16px ${seatC}50, 0 2px 6px rgba(0,0,0,0.15);display:flex;align-items:center;justify-content:center;border:3px solid ${seatC};">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${seatC}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/>
            <circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>
          </svg>
        </div>
      </div>
      <div style="position:absolute;top:0;left:50%;transform:translateX(-50%);background:${speedC};color:white;padding:2px 8px;border-radius:10px;font-size:9px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.25);line-height:14px;letter-spacing:0.3px;">
        ${speed != null && speed > 0 ? Math.round(speed) + ' km/h' : speedLabel}
      </div>
    </div>
  `;
  return el;
}

function createStopMarkerEl(color: string, isSelected: boolean = false): HTMLDivElement {
  const size = isSelected ? 18 : 14;
  const border = isSelected ? 3 : 2;
  const el = document.createElement('div');
  el.innerHTML = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color || '#6366f1'};border:${border}px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);transition:all 0.2s;"></div>`;
  return el;
}

export default function StudentMap() {
  const { signOut } = useAuth();
  const { userLocation } = useLocation();
  const [buses, setBuses] = useState<BusWithDetails[]>([]);
  const [routesWithStops, setRoutesWithStops] = useState<RouteWithStops[]>([]);
  const [selectedBus, setSelectedBus] = useState<BusWithDetails | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<Array<{ id: string; title: string; message: string }>>([]);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<Set<string>>(new Set());
  const [showAnnouncements, setShowAnnouncements] = useState(false);
  const [showRouteSearch, setShowRouteSearch] = useState(false);
  const [originStop, setOriginStop] = useState<string | null>(null);
  const [destinationStop, setDestinationStop] = useState<string | null>(null);
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchField, setSearchField] = useState<'origin' | 'destination'>('origin');
  const [mapLoaded, setMapLoaded] = useState(false);
  const [geocodeResults, setGeocodeResults] = useState<Array<{ name: string; latitude: number; longitude: number; place_name: string }>>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Welcome flow states
  const [welcomeStep, setWelcomeStep] = useState<'idle' | 'locating' | 'show-buses' | 'prompt-route' | 'done'>('idle');
  const [nearbyBuses, setNearbyBuses] = useState<Array<BusWithDetails & { distance: number; routeName: string }>>([]);
  const welcomeTriggeredRef = useRef(false);

  const mapRef = useRef<mapboxgl.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const busMarkersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const stopMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const routeSourceIdsRef = useRef<string[]>([]);
  const highlightSourceIdRef = useRef<string | null>(null);
  const searchMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const routeInfoMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const hasFitBoundsRef = useRef(false);
  const userMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const [navigationActive, setNavigationActive] = useState(false);

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    mapboxgl.accessToken = MAPBOX_TOKEN;
    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: MAPBOX_STYLE,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
    });

    map.on('load', () => setMapLoaded(true));
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // User location now comes from global LocationProvider

  // User location marker (Google Maps-style blue dot)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !userLocation) return;

    if (userMarkerRef.current) {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
      return;
    }

    const el = document.createElement('div');
    el.style.zIndex = '999';
    el.innerHTML = `
      <div style="position:relative;width:80px;height:80px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:0;border-radius:50%;background:rgba(220,38,38,0.12);animation:user-loc-wave 3s ease-out infinite;"></div>
        <div style="position:absolute;inset:10px;border-radius:50%;background:rgba(220,38,38,0.10);animation:user-loc-wave 3s ease-out 0.8s infinite;"></div>
        <div style="position:absolute;inset:20px;border-radius:50%;background:rgba(220,38,38,0.08);animation:user-loc-glow 2s ease-in-out infinite;"></div>
        <div style="width:20px;height:20px;border-radius:50%;background:linear-gradient(135deg,#dc2626,#991b1b);border:3.5px solid white;box-shadow:0 0 12px rgba(220,38,38,0.6),0 0 24px rgba(220,38,38,0.3),0 2px 6px rgba(0,0,0,0.15);position:relative;z-index:2;"></div>
      </div>
    `;

    const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
      .setLngLat([userLocation.lng, userLocation.lat])
      .addTo(map);

    const popup = new mapboxgl.Popup({ offset: 15 }).setHTML(`
      <div style="font-family:'Plus Jakarta Sans',system-ui;padding:4px 0;">
        <strong style="font-size:13px;">📍 আপনার অবস্থান</strong><br/>
        <span style="font-size:10px;color:#666;">${userLocation.lat.toFixed(5)}, ${userLocation.lng.toFixed(5)}</span>
      </div>
    `);
    marker.setPopup(popup);
    userMarkerRef.current = marker;
  }, [userLocation, mapLoaded]);

  // Fetch data
  useEffect(() => {
    fetchBuses();
    fetchAnnouncements();
    fetchRoutesWithStops();
    const interval = setInterval(fetchBuses, 5000);

    const routesChannel = supabase
      .channel('routes-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'routes' }, () => {
        clearRouteCache();
        fetchRoutesWithStops();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'route_stops' }, () => {
        clearRouteCache();
        fetchRoutesWithStops();
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(routesChannel);
    };
  }, []);

  // Welcome flow: trigger when user location + buses + routes are ready
  useEffect(() => {
    if (welcomeTriggeredRef.current) return;
    if (!userLocation || !mapLoaded || !mapRef.current) return;
    if (routesWithStops.length === 0) return;
    
    welcomeTriggeredRef.current = true;
    setWelcomeStep('locating');

    // Step 1: Fly to user location
    mapRef.current.flyTo({ center: [userLocation.lng, userLocation.lat], zoom: 14, duration: 1500 });

    // Step 2: After fly completes, show nearest buses
    setTimeout(() => {
      if (buses.length > 0 && userLocation) {
        const busesWithDist = buses.map(bus => {
          const distance = getDistanceKm(userLocation.lat, userLocation.lng, bus.latitude, bus.longitude);
          // Find which route this bus is on
          let routeName = 'Unknown Route';
          for (const route of routesWithStops) {
            // Check driver assignments or just find closest route
            const routeStops = route.stops;
            if (routeStops.length > 0) {
              const minDist = Math.min(...routeStops.map(s => getDistanceKm(bus.latitude, bus.longitude, s.latitude, s.longitude)));
              if (minDist < 2) {
                routeName = route.name;
                break;
              }
            }
          }
          return { ...bus, distance, routeName };
        });
        busesWithDist.sort((a, b) => a.distance - b.distance);
        setNearbyBuses(busesWithDist.slice(0, 5));
      }
      setWelcomeStep('show-buses');

      // Step 3: After showing buses, prompt route selection
      setTimeout(() => {
        setWelcomeStep('prompt-route');
      }, 5000);
    }, 2000);
  }, [userLocation, mapLoaded, buses, routesWithStops]);

  // Update nearby buses distances in real-time
  useEffect(() => {
    if (welcomeStep !== 'show-buses' && welcomeStep !== 'prompt-route') return;
    if (!userLocation || buses.length === 0) return;

    const busesWithDist = buses.map(bus => {
      const distance = getDistanceKm(userLocation.lat, userLocation.lng, bus.latitude, bus.longitude);
      let routeName = 'Unknown Route';
      for (const route of routesWithStops) {
        const routeStops = route.stops;
        if (routeStops.length > 0) {
          const minDist = Math.min(...routeStops.map(s => getDistanceKm(bus.latitude, bus.longitude, s.latitude, s.longitude)));
          if (minDist < 2) {
            routeName = route.name;
            break;
          }
        }
      }
      return { ...bus, distance, routeName };
    });
    busesWithDist.sort((a, b) => a.distance - b.distance);
    setNearbyBuses(busesWithDist.slice(0, 5));
  }, [buses, userLocation, welcomeStep, routesWithStops]);

  // Update bus markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentIds = new Set(buses.map(b => b.id));

    busMarkersRef.current.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.remove();
        busMarkersRef.current.delete(id);
      }
    });

    buses.forEach((bus) => {
      const existing = busMarkersRef.current.get(bus.id);
      if (existing) {
        existing.setLngLat([bus.longitude, bus.latitude]);
        const el = existing.getElement();
        const newEl = createBusMarkerEl(bus.seat_status, bus.speed, bus.bus_number);
        el.innerHTML = newEl.innerHTML;
      } else {
        const el = createBusMarkerEl(bus.seat_status, bus.speed, bus.bus_number);
        el.addEventListener('click', () => setSelectedBus(bus));
        const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([bus.longitude, bus.latitude])
          .addTo(map);
        busMarkersRef.current.set(bus.id, marker);
      }
    });

    if (buses.length > 0 && !hasFitBoundsRef.current) {
      const bounds = new mapboxgl.LngLatBounds();
      buses.forEach(b => bounds.extend([b.longitude, b.latitude]));
      map.fitBounds(bounds, { padding: 50, maxZoom: 15 });
      hasFitBoundsRef.current = true;
    }
  }, [buses]);

  // Update click handlers when buses change
  useEffect(() => {
    buses.forEach((bus) => {
      const marker = busMarkersRef.current.get(bus.id);
      if (marker) {
        const el = marker.getElement();
        const newEl = el.cloneNode(true) as HTMLElement;
        newEl.addEventListener('click', () => setSelectedBus(bus));
        el.parentNode?.replaceChild(newEl, el);
      }
    });
  }, [buses]);

  const fetchBuses = async () => {
    const { data } = await supabase
      .from('bus_locations')
      .select('*, buses:bus_id(bus_number, capacity)')
      .eq('is_tracking', true);

    if (data) {
      const driverIds = [...new Set(data.map((d: any) => d.driver_id).filter(Boolean))];
      let driverMap: Record<string, string> = {};
      if (driverIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('user_id, full_name')
          .in('user_id', driverIds);
        if (profiles) {
          driverMap = Object.fromEntries(profiles.map(p => [p.user_id, p.full_name || '']));
        }
      }

      const mapped: BusWithDetails[] = data.map((d: any) => ({
        ...d,
        bus_number: d.buses?.bus_number,
        capacity: d.buses?.capacity,
        driver_name: d.driver_id ? driverMap[d.driver_id] : undefined,
      }));
      setBuses(mapped);
      if (selectedBus) {
        const updated = mapped.find(b => b.id === selectedBus.id);
        if (updated) setSelectedBus(updated);
      }
    }
  };

  const fetchAnnouncements = async () => {
    const { data } = await supabase
      .from('announcements')
      .select('id, title, message')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(5);
    if (data) setAnnouncements(data);
  };

  const fetchRoutesWithStops = async () => {
    const { data: routesData } = await supabase.from('routes').select('*').eq('is_active', true);
    const { data: stopsData } = await supabase.from('route_stops').select('*').order('stop_order');
    if (routesData && stopsData) {
      const mapped: RouteWithStops[] = routesData.map((r: any) => ({
        ...r,
        stops: stopsData.filter((s: any) => s.route_id === r.id),
      }));
      setRoutesWithStops(mapped);
    }
  };

  // Track previous selectedRoute to only fitBounds on change
  const prevSelectedRouteRef = useRef<string | null>(null);

  // Draw route polylines and stop markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || routesWithStops.length === 0) return;

    let cancelled = false;

    // Clear previous stop markers
    stopMarkersRef.current.forEach(m => m.remove());
    stopMarkersRef.current = [];

    // Clear previous route layers/sources
    routeSourceIdsRef.current.forEach(id => {
      if (map.getLayer(id + '-border')) map.removeLayer(id + '-border');
      if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(id)) map.removeSource(id);
    });
    routeSourceIdsRef.current = [];

    const routesToShow = selectedRoute
      ? routesWithStops.filter(r => r.id === selectedRoute)
      : routesWithStops;

    const routeSelectionChanged = prevSelectedRouteRef.current !== selectedRoute;
    prevSelectedRouteRef.current = selectedRoute;

    const drawRoutes = async () => {
      for (const route of routesToShow) {
        if (cancelled) return;
        const color = route.color || '#6366f1';
        const isSelected = selectedRoute === route.id;
        const sourceId = `route-${route.id}`;

        if (route.stops.length > 1 || route.route_geometry) {
          const result = await getRoutePath(route.route_geometry, route.stops);
          if (cancelled) return;

          if (result) {
            const { path } = result; // [lng, lat][]

            if (!map.getSource(sourceId)) {
              map.addSource(sourceId, {
                type: 'geojson',
                data: {
                  type: 'Feature',
                  properties: {},
                  geometry: { type: 'LineString', coordinates: path },
                },
              });

              if (isSelected) {
                map.addLayer({
                  id: sourceId + '-border',
                  type: 'line',
                  source: sourceId,
                  paint: { 'line-color': '#ffffff', 'line-width': 11, 'line-opacity': 0.4 },
                  layout: { 'line-cap': 'round', 'line-join': 'round' },
                });
              }

              map.addLayer({
                id: sourceId,
                type: 'line',
                source: sourceId,
                paint: {
                  'line-color': color,
                  'line-width': isSelected ? 7 : 5,
                  'line-opacity': isSelected ? 1 : 0.7,
                },
                layout: { 'line-cap': 'round', 'line-join': 'round' },
              });

              routeSourceIdsRef.current.push(sourceId);
            }
          }
        }

        if (cancelled) return;

        // Stop markers
        route.stops.forEach((stop, idx) => {
          const el = createStopMarkerEl(color, isSelected);
          const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
            .setLngLat([stop.longitude, stop.latitude])
            .addTo(map);

          const popup = new mapboxgl.Popup({ offset: 10 }).setHTML(`
            <div style="font-family:'Plus Jakarta Sans',system-ui;min-width:160px;">
              <strong style="font-size:13px;">${stop.name}</strong><br/>
              <span style="font-size:11px;color:#666;">${route.name}</span><br/>
              <span style="font-size:10px;color:#999;">Stop #${stop.stop_order}</span>
            </div>
          `);
          marker.setPopup(popup);
          stopMarkersRef.current.push(marker);

          // Selected route: numbered labels
          if (isSelected) {
            const labelEl = document.createElement('div');
            labelEl.innerHTML = `<div style="background:${color};color:white;padding:3px 10px;border-radius:12px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.25);font-family:'Plus Jakarta Sans',system-ui;">${idx + 1}. ${stop.name}</div>`;
            const label = new mapboxgl.Marker({ element: labelEl, anchor: 'bottom', offset: [0, -12] })
              .setLngLat([stop.longitude, stop.latitude])
              .addTo(map);
            stopMarkersRef.current.push(label);
          }
        });
      }

      // Fit bounds
      const shouldFitBounds = routeSelectionChanged && (selectedRoute || !hasFitBoundsRef.current);
      if (!cancelled && shouldFitBounds) {
        const allRouteStops = routesToShow.flatMap(r => r.stops);
        if (allRouteStops.length > 0) {
          const bounds = new mapboxgl.LngLatBounds();
          allRouteStops.forEach(s => bounds.extend([s.longitude, s.latitude]));
          map.fitBounds(bounds, { padding: 80, maxZoom: 14 });
          if (!selectedRoute) hasFitBoundsRef.current = true;
        }
      }
    };

    drawRoutes();

    return () => {
      cancelled = true;
    };
  }, [routesWithStops, selectedRoute, mapLoaded]);

  // Nearest stop helpers
  const findNearestStop = (bus: BusWithDetails) => {
    let nearest: { name: string; distance: number; routeName: string } | null = null;
    routesWithStops.forEach(route => {
      route.stops.forEach(stop => {
        const dist = getDistanceKm(bus.latitude, bus.longitude, stop.latitude, stop.longitude);
        if (!nearest || dist < nearest.distance) {
          nearest = { name: stop.name, distance: dist, routeName: route.name };
        }
      });
    });
    return nearest;
  };

  const findNearestBusForStop = (stopLat: number, stopLng: number) => {
    let nearest: { bus_number: string; distance: number } | null = null;
    buses.forEach(bus => {
      const dist = getDistanceKm(bus.latitude, bus.longitude, stopLat, stopLng);
      if (!nearest || dist < nearest.distance) {
        nearest = { bus_number: bus.bus_number || 'Bus', distance: dist };
      }
    });
    return nearest;
  };

  // Arrival predictions ticker
  const [tickerIndex, setTickerIndex] = useState(0);
  const predictions = useMemo(() => {
    if (!userLocation || buses.length === 0) return [];
    const msgs: Array<{ icon: string; text: string; color: string }> = [];
    buses.forEach(bus => {
      const eta = calculateETA(bus.latitude, bus.longitude, userLocation.lat, userLocation.lng, bus.speed);
      msgs.push({ icon: '🚌', text: `${bus.bus_number || 'Bus'} arriving in ${eta} min`, color: 'text-primary' });
      const seatColor = getSeatColor(bus.seat_status);
      if (seatColor === 'red') {
        msgs.push({ icon: '🔴', text: `${bus.bus_number || 'Bus'} ${getSeatLabel(bus.seat_status).toLowerCase()}`, color: 'text-destructive' });
      }
    });
    return msgs;
  }, [buses, userLocation]);

  useEffect(() => {
    if (predictions.length <= 1) return;
    const interval = setInterval(() => setTickerIndex(i => (i + 1) % predictions.length), 3000);
    return () => clearInterval(interval);
  }, [predictions.length]);

  // Stop search
  const allStops = useMemo(() => {
    return routesWithStops.flatMap(route =>
      route.stops.map(stop => ({ ...stop, routeId: route.id, routeName: route.name, routeColor: route.color }))
    );
  }, [routesWithStops]);

  const uniqueStops = useMemo(() => {
    const map = new Map<string, { name: string; latitude: number; longitude: number; routes: Array<{ id: string; name: string; color: string | null }> }>();
    for (const stop of allStops) {
      const key = stop.name.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name: stop.name, latitude: stop.latitude, longitude: stop.longitude, routes: [] });
      }
      const entry = map.get(key)!;
      if (!entry.routes.some(r => r.id === stop.routeId)) {
        entry.routes.push({ id: stop.routeId, name: stop.routeName, color: stop.routeColor });
      }
    }
    return Array.from(map.values());
  }, [allStops]);

  const filteredStops = useMemo(() => {
    if (!searchQuery.trim()) return uniqueStops;
    const q = searchQuery.toLowerCase();
    return uniqueStops.filter(s => s.name.toLowerCase().includes(q) || s.routes.some(r => r.name.toLowerCase().includes(q)));
  }, [uniqueStops, searchQuery]);

  // Mapbox Geocoding search
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.length < 2) {
      setGeocodeResults([]);
      return;
    }
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        // Search both Mapbox and Nominatim (OpenStreetMap) in parallel for better coverage
        const bbox = '88.0,20.0,93.0,27.0';
        const mapboxUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(searchQuery)}.json?access_token=${MAPBOX_TOKEN}&country=bd&bbox=${bbox}&limit=3&language=bn,en`;
        const nominatimUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(searchQuery)}&format=json&countrycodes=bd&limit=5&viewbox=88.0,27.0,93.0,20.0&bounded=1&accept-language=bn,en`;

        const [mapboxRes, nominatimRes] = await Promise.allSettled([
          fetch(mapboxUrl),
          fetch(nominatimUrl),
        ]);

        const results: Array<{ name: string; latitude: number; longitude: number; place_name: string }> = [];
        const seen = new Set<string>();

        // Parse Mapbox results
        if (mapboxRes.status === 'fulfilled' && mapboxRes.value.ok) {
          const data = await mapboxRes.value.json();
          for (const f of (data.features || [])) {
            const key = `${(f.center[1] as number).toFixed(4)},${(f.center[0] as number).toFixed(4)}`;
            if (!seen.has(key)) {
              seen.add(key);
              results.push({
                name: f.text || f.place_name,
                place_name: f.place_name,
                latitude: f.center[1],
                longitude: f.center[0],
              });
            }
          }
        }

        // Parse Nominatim results
        if (nominatimRes.status === 'fulfilled' && nominatimRes.value.ok) {
          const data = await nominatimRes.value.json();
          for (const item of data) {
            const lat = parseFloat(item.lat);
            const lng = parseFloat(item.lon);
            const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
            if (!seen.has(key)) {
              seen.add(key);
              results.push({
                name: item.display_name.split(',')[0],
                place_name: item.display_name,
                latitude: lat,
                longitude: lng,
              });
            }
          }
        }

        setGeocodeResults(results.slice(0, 8));
      } catch (e) {
        console.warn('Geocoding failed:', e);
      }
      setIsSearching(false);
    }, 500);
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [searchQuery]);

  // Route search matching — finds ALL matching routes and picks the SHORTEST path
  const matchingRouteSegment = useMemo(() => {
    if (!originStop || !destinationStop || !originCoords || !destCoords) return null;

    const originKey = originStop.trim().toLowerCase();
    const destKey = destinationStop.trim().toLowerCase();

    type MatchType = {
      routeId: string; routeName: string; routeColor: string; routeGeometry: any;
      stops: Array<{ id: string; name: string; latitude: number; longitude: number; stop_order: number }>;
      origin: { name: string; latitude: number; longitude: number };
      destination: { name: string; latitude: number; longitude: number };
      totalDistance: number;
    };

    const allMatches: MatchType[] = [];

    // Find ALL routes where both origin and destination exist
    for (const route of routesWithStops) {
      const originIdx = route.stops.findIndex(s => s.name.trim().toLowerCase() === originKey);
      const destIdx = route.stops.findIndex(s => s.name.trim().toLowerCase() === destKey);
      if (originIdx !== -1 && destIdx !== -1 && originIdx !== destIdx) {
        const start = Math.min(originIdx, destIdx);
        const end = Math.max(originIdx, destIdx);
        const segmentStops = route.stops.slice(start, end + 1);

        // Calculate total distance along segment stops
        let totalDistance = 0;
        for (let i = 0; i < segmentStops.length - 1; i++) {
          totalDistance += getDistanceKm(
            segmentStops[i].latitude, segmentStops[i].longitude,
            segmentStops[i + 1].latitude, segmentStops[i + 1].longitude
          );
        }

        allMatches.push({
          routeId: route.id,
          routeName: route.name,
          routeColor: route.color || '#6366f1',
          routeGeometry: route.route_geometry,
          stops: segmentStops,
          origin: route.stops[originIdx],
          destination: route.stops[destIdx],
          totalDistance,
        });
      }
    }

    // Pick the shortest route by total distance
    if (allMatches.length > 0) {
      allMatches.sort((a, b) => a.totalDistance - b.totalDistance);
      return allMatches[0];
    }

    // Also check if origin OR destination matches a stop — find closest route
    // by proximity to the non-matching coordinate
    const proximityMatches: MatchType[] = [];
    for (const route of routesWithStops) {
      if (route.stops.length < 2) continue;
      const originIdx = route.stops.findIndex(s => s.name.trim().toLowerCase() === originKey);
      const destIdx = route.stops.findIndex(s => s.name.trim().toLowerCase() === destKey);

      // One matches, find nearest stop for the other
      if (originIdx !== -1 && destIdx === -1) {
        let nearestIdx = -1, nearestDist = Infinity;
        for (let i = 0; i < route.stops.length; i++) {
          if (i === originIdx) continue;
          const d = getDistanceKm(destCoords.lat, destCoords.lng, route.stops[i].latitude, route.stops[i].longitude);
          if (d < nearestDist && d < 2) { nearestDist = d; nearestIdx = i; }
        }
        if (nearestIdx !== -1) {
          const start = Math.min(originIdx, nearestIdx);
          const end = Math.max(originIdx, nearestIdx);
          const segmentStops = route.stops.slice(start, end + 1);
          let totalDistance = 0;
          for (let i = 0; i < segmentStops.length - 1; i++) {
            totalDistance += getDistanceKm(segmentStops[i].latitude, segmentStops[i].longitude, segmentStops[i + 1].latitude, segmentStops[i + 1].longitude);
          }
          proximityMatches.push({
            routeId: route.id, routeName: route.name, routeColor: route.color || '#6366f1',
            routeGeometry: route.route_geometry, stops: segmentStops,
            origin: route.stops[originIdx],
            destination: route.stops[nearestIdx],
            totalDistance,
          });
        }
      } else if (destIdx !== -1 && originIdx === -1) {
        let nearestIdx = -1, nearestDist = Infinity;
        for (let i = 0; i < route.stops.length; i++) {
          if (i === destIdx) continue;
          const d = getDistanceKm(originCoords.lat, originCoords.lng, route.stops[i].latitude, route.stops[i].longitude);
          if (d < nearestDist && d < 2) { nearestDist = d; nearestIdx = i; }
        }
        if (nearestIdx !== -1) {
          const start = Math.min(nearestIdx, destIdx);
          const end = Math.max(nearestIdx, destIdx);
          const segmentStops = route.stops.slice(start, end + 1);
          let totalDistance = 0;
          for (let i = 0; i < segmentStops.length - 1; i++) {
            totalDistance += getDistanceKm(segmentStops[i].latitude, segmentStops[i].longitude, segmentStops[i + 1].latitude, segmentStops[i + 1].longitude);
          }
          proximityMatches.push({
            routeId: route.id, routeName: route.name, routeColor: route.color || '#6366f1',
            routeGeometry: route.route_geometry, stops: segmentStops,
            origin: route.stops[nearestIdx],
            destination: route.stops[destIdx],
            totalDistance,
          });
        }
      }
    }

    if (proximityMatches.length > 0) {
      proximityMatches.sort((a, b) => a.totalDistance - b.totalDistance);
      return proximityMatches[0];
    }

    // Fallback: direct route between any two places using OSRM road routing
    const directDist = getDistanceKm(originCoords.lat, originCoords.lng, destCoords.lat, destCoords.lng);
    return {
      routeId: 'direct',
      routeName: 'সরাসরি রুট',
      routeColor: '#3b82f6',
      routeGeometry: null,
      stops: [
        { id: 'origin', name: originStop, latitude: originCoords.lat, longitude: originCoords.lng, stop_order: 0 },
        { id: 'dest', name: destinationStop, latitude: destCoords.lat, longitude: destCoords.lng, stop_order: 1 },
      ],
      origin: { name: originStop, latitude: originCoords.lat, longitude: originCoords.lng },
      destination: { name: destinationStop, latitude: destCoords.lat, longitude: destCoords.lng },
      totalDistance: directDist,
    };
  }, [originStop, destinationStop, originCoords, destCoords, routesWithStops]);

  // Draw highlighted route segment + origin/destination markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    // Remove previous highlight
    const prevId = highlightSourceIdRef.current;
    if (prevId) {
      if (map.getLayer(prevId + '-border')) map.removeLayer(prevId + '-border');
      if (map.getLayer(prevId)) map.removeLayer(prevId);
      if (map.getSource(prevId)) map.removeSource(prevId);
      highlightSourceIdRef.current = null;
    }

    // Remove previous search markers
    searchMarkersRef.current.forEach(m => m.remove());
    searchMarkersRef.current = [];

    if (!matchingRouteSegment || matchingRouteSegment.stops.length < 2) return;

    let cancelled = false;
    const drawHighlight = async () => {
      let coordinates: [number, number][] | null = null;

      // Try to extract segment from stored route geometry first
      if (matchingRouteSegment.routeGeometry) {
        const fullPath = parseStoredGeometry(matchingRouteSegment.routeGeometry);
        if (fullPath && fullPath.length > 1) {
          const originLng = matchingRouteSegment.origin.longitude;
          const originLat = matchingRouteSegment.origin.latitude;
          const destLng = matchingRouteSegment.destination.longitude;
          const destLat = matchingRouteSegment.destination.latitude;

          let originIdx = 0;
          let destIdx = fullPath.length - 1;
          let minOriginDist = Infinity;
          let minDestDist = Infinity;

          for (let i = 0; i < fullPath.length; i++) {
            const dO = Math.hypot(fullPath[i][0] - originLng, fullPath[i][1] - originLat);
            const dD = Math.hypot(fullPath[i][0] - destLng, fullPath[i][1] - destLat);
            if (dO < minOriginDist) { minOriginDist = dO; originIdx = i; }
            if (dD < minDestDist) { minDestDist = dD; destIdx = i; }
          }

          const start = Math.min(originIdx, destIdx);
          const end = Math.max(originIdx, destIdx);
          if (end > start) {
            coordinates = fullPath.slice(start, end + 1);
          }
        }
      }

      // Fallback to OSRM road routing
      if (!coordinates || coordinates.length < 2) {
        const roadPath = await fetchRoadRoute(matchingRouteSegment.stops);
        if (cancelled) return;
        coordinates = roadPath || matchingRouteSegment.stops.map(s => [s.longitude, s.latitude] as [number, number]);
      }
      if (cancelled) return;

      const sourceId = 'highlight-route';
      const routeColor = matchingRouteSegment.routeColor;

      if (map.getSource(sourceId)) {
        (map.getSource(sourceId) as mapboxgl.GeoJSONSource).setData({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates },
        });
      } else {
        map.addSource(sourceId, {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates },
          },
        });
        // Border/glow layer
        map.addLayer({
          id: sourceId + '-border',
          type: 'line',
          source: sourceId,
          paint: { 'line-color': routeColor, 'line-width': 12, 'line-opacity': 0.25 },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
        map.addLayer({
          id: sourceId,
          type: 'line',
          source: sourceId,
          paint: { 'line-color': routeColor, 'line-width': 6, 'line-opacity': 1 },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
      }
      highlightSourceIdRef.current = sourceId;

      // Add origin marker (green)
      const originEl = document.createElement('div');
      originEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="background:#22c55e;color:white;padding:4px 10px;border-radius:12px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.3);font-family:'Plus Jakarta Sans',system-ui;">
          ${matchingRouteSegment.origin.name}
        </div>
        <div style="width:16px;height:16px;border-radius:50%;background:#22c55e;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);margin-top:4px;"></div>
      </div>`;
      const originMarker = new mapboxgl.Marker({ element: originEl, anchor: 'bottom' })
        .setLngLat([matchingRouteSegment.origin.longitude, matchingRouteSegment.origin.latitude])
        .addTo(map);
      searchMarkersRef.current.push(originMarker);

      // Add destination marker (red)
      const destEl = document.createElement('div');
      destEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="background:#ef4444;color:white;padding:4px 10px;border-radius:12px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.3);font-family:'Plus Jakarta Sans',system-ui;">
          ${matchingRouteSegment.destination.name}
        </div>
        <div style="width:16px;height:16px;border-radius:50%;background:#ef4444;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);margin-top:4px;"></div>
      </div>`;
      const destMarker = new mapboxgl.Marker({ element: destEl, anchor: 'bottom' })
        .setLngLat([matchingRouteSegment.destination.longitude, matchingRouteSegment.destination.latitude])
        .addTo(map);
      searchMarkersRef.current.push(destMarker);

      // Fit bounds
      const bounds = new mapboxgl.LngLatBounds();
      coordinates.forEach(c => bounds.extend(c as [number, number]));
      map.fitBounds(bounds, { padding: 80, maxZoom: 15 });
    };
    drawHighlight();
    return () => { cancelled = true; };
  }, [matchingRouteSegment, mapLoaded]);

  const getBestBus = () => {
    if (!userLocation || buses.length < 2) return null;
    return buses.reduce((best, bus) => {
      const eta = calculateETA(bus.latitude, bus.longitude, userLocation.lat, userLocation.lng, bus.speed);
      const seatScore = getSeatColor(bus.seat_status) === 'green' ? 0 : getSeatColor(bus.seat_status) === 'yellow' ? 1 : 2;
      const score = eta + seatScore * 5;
      const bestEta = calculateETA(best.latitude, best.longitude, userLocation.lat, userLocation.lng, best.speed);
      const bestSeatScore = getSeatColor(best.seat_status) === 'green' ? 0 : getSeatColor(best.seat_status) === 'yellow' ? 1 : 2;
      const bestScore = bestEta + bestSeatScore * 5;
      return score < bestScore ? bus : best;
    });
  };

  const bestBus = getBestBus();

  return (
    <div className="h-screen w-screen relative overflow-hidden">
      {/* Map */}
      <div ref={mapContainerRef} className="h-full w-full z-0" />

      {/* My Location button (Google Maps style) */}
      {userLocation && (
        <button
          onClick={() => {
            mapRef.current?.flyTo({ center: [userLocation.lng, userLocation.lat], zoom: 16, duration: 800 });
          }}
          className="absolute bottom-32 right-4 z-[900] w-11 h-11 rounded-full bg-background shadow-lg border border-border flex items-center justify-center hover:bg-muted active:scale-95 transition-all"
          title="আমার অবস্থান"
        >
          <Locate className="w-5 h-5 text-primary" />
        </button>
      )}

      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 z-[1000] p-4">
        <div className="glass-card p-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center">
              <Bus className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="font-bold text-foreground text-sm">UniTrack</h1>
              <p className="text-xs text-muted-foreground">{buses.length} buses active</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="relative rounded-xl"
              onClick={() => { setShowRouteSearch(!showRouteSearch); setShowAnnouncements(false); }}
            >
              <Route className="w-5 h-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="relative rounded-xl"
              onClick={() => {
                if (!showAnnouncements) {
                  setReadAnnouncementIds(new Set(announcements.map(a => a.id)));
                }
                setShowAnnouncements(!showAnnouncements);
                setShowRouteSearch(false);
              }}
            >
              <Bell className="w-5 h-5" />
              {(() => {
                const unread = announcements.filter(a => !readAnnouncementIds.has(a.id)).length;
                return unread > 0 ? (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full gradient-danger text-[10px] text-primary-foreground flex items-center justify-center">
                    {unread}
                  </span>
                ) : null;
              })()}
            </Button>
            <Button variant="ghost" size="icon" className="rounded-xl" onClick={signOut}>
              <LogOut className="w-5 h-5" />
            </Button>
          </div>
        </div>

        {/* Route filter chips */}
        {routesWithStops.length > 0 && (
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              onClick={() => setSelectedRoute(null)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                !selectedRoute ? 'bg-primary text-primary-foreground' : 'glass-card text-foreground'
              }`}
            >
              All Routes
            </button>
            {routesWithStops.map(route => (
              <button
                key={route.id}
                onClick={() => setSelectedRoute(selectedRoute === route.id ? null : route.id)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 ${
                  selectedRoute === route.id ? 'text-primary-foreground' : 'glass-card text-foreground'
                }`}
                style={selectedRoute === route.id ? { background: route.color || '#6366f1' } : {}}
              >
                <span className="w-2 h-2 rounded-full" style={{ background: route.color || '#6366f1' }} />
                {route.name.replace(/^R\d+ - /, '')}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Google Maps style floating search bar */}
      {!showRouteSearch && (
        <button
          onClick={() => { setShowRouteSearch(true); setShowAnnouncements(false); }}
          className="absolute z-[999] left-4 right-4 flex items-center gap-3 active:scale-[0.99] transition-all duration-200"
          style={{ top: routesWithStops.length > 0 ? '108px' : '72px' }}
        >
          <div className="w-full bg-white dark:bg-card rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.15)] px-4 py-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
              <Search className="w-4 h-4 text-primary" />
            </div>
            <span className="text-sm text-muted-foreground font-medium flex-1 text-left">Search here...</span>
            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
              <Route className="w-4 h-4 text-muted-foreground" />
            </div>
          </div>
        </button>
      )}

      <AnimatePresence>
        {showAnnouncements && (
          <>
            <div className="fixed inset-0 z-[999]" onClick={() => setShowAnnouncements(false)} />
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="absolute top-20 left-4 right-4 z-[1000] glass-card p-4 max-h-60 overflow-auto"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-foreground">Announcements</h3>
                <button onClick={() => setShowAnnouncements(false)}>
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>
              {announcements.length === 0 ? (
                <p className="text-sm text-muted-foreground">No announcements</p>
              ) : (
                announcements.map(a => (
                  <div key={a.id} className="mb-3 last:mb-0">
                    <p className="font-medium text-sm text-foreground">{a.title}</p>
                    <p className="text-xs text-muted-foreground">{a.message}</p>
                  </div>
                ))
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Compact inline search bar */}
      <AnimatePresence>
        {showRouteSearch && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="absolute top-[72px] left-0 right-0 z-[1001] px-3"
            style={{ top: routesWithStops.length > 0 ? '108px' : '72px' }}
          >
            {/* Google Maps-style navigation result */}
            {matchingRouteSegment && !searchQuery.trim() && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-card overflow-hidden mb-2"
              >
                {/* Route time header - bold colored banner */}
                <div
                  className="px-4 py-3 flex items-center justify-between"
                  style={{ background: matchingRouteSegment.routeColor }}
                >
                  <div className="text-white">
                    <p className="text-2xl font-extrabold leading-none">
                      {Math.round((matchingRouteSegment.totalDistance || 0) / 25 * 60)} min
                    </p>
                    <p className="text-white/80 text-[11px] font-medium mt-0.5">
                      {matchingRouteSegment.totalDistance?.toFixed(1)} km
                      {matchingRouteSegment.routeId !== 'direct' ? ` • ${matchingRouteSegment.stops.length} stops` : ''}
                    </p>
                  </div>
                  {matchingRouteSegment.routeId !== 'direct' && (
                    <span className="px-2.5 py-1 rounded-full bg-white/20 text-white text-[10px] font-bold backdrop-blur-sm">
                      🚌 {matchingRouteSegment.routeName.replace(/^R\d+ - /, '')}
                    </span>
                  )}
                </div>

                {/* Origin → Destination with timeline */}
                <div className="px-4 py-3">
                  <div className="flex gap-3">
                    <div className="flex flex-col items-center pt-0.5">
                      <div className="w-3 h-3 rounded-full bg-[#22c55e] border-2 border-[#16a34a] shadow-sm" />
                      <div className="w-0.5 flex-1 bg-gradient-to-b from-[#22c55e] to-destructive my-1 min-h-[20px]" />
                      <div className="w-3 h-3 rounded-full bg-destructive border-2 border-red-700 shadow-sm" />
                    </div>
                    <div className="flex-1 flex flex-col justify-between min-h-[44px]">
                      <div>
                        <p className="text-xs font-bold text-foreground">{matchingRouteSegment.origin.name}</p>
                        <p className="text-[10px] text-muted-foreground">Starting point</p>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-foreground">{matchingRouteSegment.destination.name}</p>
                        <p className="text-[10px] text-muted-foreground">Destination</p>
                      </div>
                    </div>
                  </div>

                  {matchingRouteSegment.routeId !== 'direct' && matchingRouteSegment.stops.length > 2 && (
                    <div className="mt-2 ml-1.5 pl-4 border-l-2 border-dashed border-border">
                      <p className="text-[10px] text-muted-foreground font-semibold mb-1">Via stops:</p>
                      <div className="flex flex-wrap gap-1">
                        {matchingRouteSegment.stops.slice(1, -1).map((s) => (
                          <span key={s.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-[9px] font-medium text-foreground">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: matchingRouteSegment.routeColor }} />
                            {s.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {buses.length > 0 && (() => {
                    const nearestToOrigin = findNearestBusForStop(matchingRouteSegment.origin.latitude, matchingRouteSegment.origin.longitude);
                    if (!nearestToOrigin) return null;
                    return (
                      <div className="mt-2.5 p-2 rounded-lg bg-primary/5 border border-primary/10 flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                          <Bus className="w-3.5 h-3.5 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[10px] font-semibold text-foreground">{nearestToOrigin.bus_number} nearby</p>
                          <p className="text-[9px] text-muted-foreground">{nearestToOrigin.distance.toFixed(1)} km from {matchingRouteSegment.origin.name}</p>
                        </div>
                        <span className="text-xs font-bold text-primary">{nearestToOrigin.distance.toFixed(1)} km</span>
                      </div>
                    );
                  })()}
                </div>

                {/* Start navigation button */}
                <div className="px-4 pb-3">
                  <button
                    onClick={() => {
                      const map = mapRef.current;
                      if (map && matchingRouteSegment) {
                        const bounds = new mapboxgl.LngLatBounds();
                        matchingRouteSegment.stops.forEach(s => bounds.extend([s.longitude, s.latitude]));
                        map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 1000 });
                      }
                    }}
                    className="w-full py-2.5 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform shadow-lg"
                    style={{ background: matchingRouteSegment.routeColor }}
                  >
                    <Navigation className="w-4 h-4" />
                    Start Navigation
                  </button>
                </div>
              </motion.div>
            )}

            {/* From / To inline inputs */}
            <div className="glass-card p-2.5 relative">
              <div className="flex items-center gap-2">
                <div className="flex flex-col items-center gap-0.5 shrink-0 py-1">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#22c55e] border-2 border-white shadow" />
                  <div className="w-px h-3 bg-border" />
                  <div className="w-2.5 h-2.5 rounded-full bg-destructive border-2 border-white shadow" />
                </div>
                <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                  <input
                    type="text"
                    value={searchField === 'origin' ? searchQuery : (originStop || '')}
                    onChange={(e) => {
                      setSearchField('origin');
                      setSearchQuery(e.target.value);
                      if (originStop) { setOriginStop(null); setOriginCoords(null); }
                    }}
                    onFocus={() => {
                      setSearchField('origin');
                      if (originStop) setSearchQuery(originStop);
                    }}
                    placeholder="কোথা থেকে? (From)"
                    className="w-full px-3 py-1.5 rounded-lg bg-muted text-foreground text-xs border border-border focus:outline-none focus:border-primary placeholder:text-muted-foreground"
                  />
                  <input
                    type="text"
                    value={searchField === 'destination' ? searchQuery : (destinationStop || '')}
                    onChange={(e) => {
                      setSearchField('destination');
                      setSearchQuery(e.target.value);
                      if (destinationStop) { setDestinationStop(null); setDestCoords(null); }
                    }}
                    onFocus={() => {
                      setSearchField('destination');
                      if (destinationStop) setSearchQuery(destinationStop);
                    }}
                    placeholder="কোথায়? (To)"
                    className="w-full px-3 py-1.5 rounded-lg bg-muted text-foreground text-xs border border-border focus:outline-none focus:border-primary placeholder:text-muted-foreground"
                  />
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  {originStop && destinationStop ? (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-lg active:scale-95 transition-transform"
                    >
                      GO
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setShowRouteSearch(false);
                        setOriginStop(null); setDestinationStop(null);
                        setOriginCoords(null); setDestCoords(null);
                        setSearchQuery(''); setGeocodeResults([]);
                        const map = mapRef.current;
                        const prevId = highlightSourceIdRef.current;
                        if (map && prevId) {
                          if (map.getLayer(prevId + '-border')) map.removeLayer(prevId + '-border');
                          if (map.getLayer(prevId)) map.removeLayer(prevId);
                          if (map.getSource(prevId)) map.removeSource(prevId);
                          highlightSourceIdRef.current = null;
                        }
                        searchMarkersRef.current.forEach(m => m.remove());
                        searchMarkersRef.current = [];
                      }}
                      className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center"
                    >
                      <X className="w-4 h-4 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>

              {searchQuery.trim().length >= 1 && (
                <div className="mt-2 max-h-44 overflow-auto border-t border-border pt-2 space-y-0.5">
                  {filteredStops.length > 0 && (
                    <>
                      {searchQuery.trim() && <p className="text-[10px] text-muted-foreground px-2 py-0.5 font-semibold">🚏 Bus Stops</p>}
                      {filteredStops.slice(0, 5).map(stop => (
                        <button
                          key={`stop-${stop.name}`}
                          className="w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors hover:bg-primary/10 flex items-center gap-2 text-foreground"
                          onClick={() => {
                            const coords = { lat: stop.latitude, lng: stop.longitude };
                            if (searchField === 'origin') {
                              setOriginStop(stop.name); setOriginCoords(coords);
                              setSearchField('destination'); setSearchQuery('');
                            } else {
                              setDestinationStop(stop.name); setDestCoords(coords);
                              setSearchQuery('');
                            }
                            setGeocodeResults([]);
                          }}
                        >
                          <Bus className="w-3 h-3 text-primary shrink-0" />
                          <span className="flex-1 truncate">{stop.name}</span>
                          <div className="flex gap-1">
                            {stop.routes.slice(0, 2).map(r => (
                              <span key={r.id} className="px-1.5 py-0.5 rounded-full text-[8px] font-medium text-primary-foreground" style={{ background: r.color || '#6366f1' }}>
                                {r.name.replace(/^R\d+ - /, '').substring(0, 6)}
                              </span>
                            ))}
                          </div>
                        </button>
                      ))}
                    </>
                  )}

                  {geocodeResults.length > 0 && (
                    <>
                      <p className="text-[10px] text-muted-foreground px-2 py-0.5 font-semibold mt-1">📍 Places</p>
                      {geocodeResults.slice(0, 5).map((place, idx) => (
                        <button
                          key={`geo-${idx}`}
                          className="w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors hover:bg-primary/10 flex items-center gap-2 text-foreground"
                          onClick={() => {
                            const coords = { lat: place.latitude, lng: place.longitude };
                            if (searchField === 'origin') {
                              setOriginStop(place.name); setOriginCoords(coords);
                              setSearchField('destination'); setSearchQuery('');
                            } else {
                              setDestinationStop(place.name); setDestCoords(coords);
                              setSearchQuery('');
                            }
                            setGeocodeResults([]);
                          }}
                        >
                          <MapPin className="w-3 h-3 text-muted-foreground shrink-0" />
                          <div className="flex-1 min-w-0">
                            <span className="font-medium block truncate">{place.name}</span>
                            <span className="text-[9px] text-muted-foreground truncate block">{place.place_name}</span>
                          </div>
                        </button>
                      ))}
                    </>
                  )}

                  {isSearching && <p className="text-xs text-muted-foreground text-center py-2">🔍 Searching...</p>}
                  {searchQuery.trim().length >= 2 && !isSearching && filteredStops.length === 0 && geocodeResults.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-2">No results found</p>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Best bus suggestion */}
      {bestBus && !selectedBus && (
        <div className="absolute bottom-6 left-4 right-4 z-[1000]">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-card p-4 cursor-pointer"
            onClick={() => setSelectedBus(bestBus)}
          >
            <div className="flex items-center gap-2 mb-2">
              <Star className="w-4 h-4 text-warning" />
              <span className="text-xs font-semibold text-warning">RECOMMENDED</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                  getSeatColor(bestBus.seat_status) === 'green' ? 'seat-green' :
                  getSeatColor(bestBus.seat_status) === 'yellow' ? 'seat-yellow' : 'seat-red'
                }`}>
                  <Bus className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-bold text-foreground">{bestBus.bus_number || 'Bus'}</p>
                  <p className="text-xs text-muted-foreground">{getSeatLabel(bestBus.seat_status)}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="font-bold text-primary text-lg">
                  {userLocation ? calculateETA(bestBus.latitude, bestBus.longitude, userLocation.lat, userLocation.lng, bestBus.speed) : '?'} min
                </p>
                <p className="text-xs text-muted-foreground">
                  {userLocation ? getDistanceKm(userLocation.lat, userLocation.lng, bestBus.latitude, bestBus.longitude).toFixed(1) : '?'} km
                </p>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Arrival prediction ticker */}
      <AnimatePresence>
        {!selectedBus && predictions.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="absolute bottom-[calc(theme(spacing.6)+140px)] left-4 right-4 z-[1000]"
          >
            <div className="glass-card px-4 py-3 overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.div
                  key={tickerIndex}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.3 }}
                  className="flex items-center gap-2"
                >
                  <span className="text-base">{predictions[tickerIndex]?.icon}</span>
                  <span className={`text-sm font-medium ${predictions[tickerIndex]?.color}`}>
                    {predictions[tickerIndex]?.text}
                  </span>
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Selected bus detail panel */}
      <AnimatePresence>
        {selectedBus && (() => {
          const nearestStop = findNearestStop(selectedBus);
          return (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="absolute bottom-0 left-0 right-0 z-[1000] glass-card rounded-t-3xl p-6"
          >
            <div className="w-12 h-1.5 rounded-full bg-border mx-auto mb-4" />
            <button
              className="absolute top-4 right-4 text-muted-foreground"
              onClick={() => setSelectedBus(null)}
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-4 mb-4">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center ${
                getSeatColor(selectedBus.seat_status) === 'green' ? 'seat-green' :
                getSeatColor(selectedBus.seat_status) === 'yellow' ? 'seat-yellow' : 'seat-red'
              }`}>
                <Bus className="w-8 h-8" />
              </div>
              <div className="flex-1">
                <h3 className="text-xl font-bold text-foreground">
                  {selectedBus.bus_number || 'Bus'}
                </h3>
                {selectedBus.driver_name && (
                  <p className="text-sm text-muted-foreground">Driver: {selectedBus.driver_name}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {getSeatLabel(selectedBus.seat_status)}
                </p>
              </div>
              {bestBus?.id === selectedBus.id && (
                <span className="px-3 py-1 rounded-full bg-warning/10 text-warning text-xs font-semibold flex items-center gap-1">
                  <Star className="w-3 h-3" /> Best Choice
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="bg-muted rounded-xl p-3 text-center">
                <Clock className="w-5 h-5 mx-auto text-primary mb-1" />
                <p className="text-lg font-bold text-foreground">
                  {userLocation
                    ? calculateETA(selectedBus.latitude, selectedBus.longitude, userLocation.lat, userLocation.lng, selectedBus.speed)
                    : '?'}
                </p>
                <p className="text-xs text-muted-foreground">min ETA</p>
              </div>
              <div className="bg-muted rounded-xl p-3 text-center">
                <Navigation className="w-5 h-5 mx-auto text-primary mb-1" />
                <p className="text-lg font-bold text-foreground">
                  {userLocation
                    ? getDistanceKm(userLocation.lat, userLocation.lng, selectedBus.latitude, selectedBus.longitude).toFixed(1)
                    : '?'}
                </p>
                <p className="text-xs text-muted-foreground">km away</p>
              </div>
              <div className="bg-muted rounded-xl p-3 text-center">
                <Gauge className="w-5 h-5 mx-auto text-primary mb-1" />
                <p className="text-lg font-bold text-foreground">
                  {selectedBus.speed > 0 ? Math.round(selectedBus.speed) : 0}
                </p>
                <p className="text-xs text-muted-foreground">km/h</p>
              </div>
            </div>

            {nearestStop && (
              <div className="bg-muted rounded-xl p-3 mb-3 flex items-center gap-3">
                <MapPin className="w-5 h-5 text-primary shrink-0" />
                <div>
                  <p className="text-sm font-medium text-foreground">Next stop: {nearestStop.name}</p>
                  <p className="text-xs text-muted-foreground">{nearestStop.distance.toFixed(1)} km away</p>
                </div>
              </div>
            )}

            <p className="text-xs text-muted-foreground text-center">
              Last update: {new Date(selectedBus.updated_at).toLocaleTimeString()}
            </p>
          </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Bus list at bottom when no bus selected */}
      {!selectedBus && buses.length > 0 && !bestBus && (
        <div className="absolute bottom-6 left-4 right-4 z-[1000]">
          <div className="glass-card p-4">
            <p className="text-sm font-semibold text-foreground mb-3">{buses.length} Active Buses</p>
            <div className="space-y-2 max-h-40 overflow-auto">
              {buses.map(bus => (
                <button
                  key={bus.id}
                  className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-muted transition-colors"
                  onClick={() => setSelectedBus(bus)}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    getSeatColor(bus.seat_status) === 'green' ? 'seat-green' :
                    getSeatColor(bus.seat_status) === 'yellow' ? 'seat-yellow' : 'seat-red'
                  }`}>
                    <Bus className="w-4 h-4" />
                  </div>
                  <span className="font-medium text-sm text-foreground flex-1 text-left">{bus.bus_number || 'Bus'}</span>
                  <span className="text-xs text-muted-foreground">{getSeatLabel(bus.seat_status)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Speed legend */}
      <div className="absolute bottom-6 right-4 z-[900] glass-card px-3 py-2 rounded-xl">
        <p className="text-[9px] font-semibold text-muted-foreground mb-1">SPEED</p>
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: '#22c55e' }} />
            <span className="text-[9px] text-foreground">{'>'} 30 km/h</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: '#eab308' }} />
            <span className="text-[9px] text-foreground">10-30 km/h</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: '#ef4444' }} />
            <span className="text-[9px] text-foreground">{'<'} 10 / Stopped</span>
          </div>
        </div>
      </div>

      {/* Welcome Flow: Locating popup */}
      <AnimatePresence>
        {welcomeStep === 'locating' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: -20 }}
            transition={{ type: 'spring', damping: 20, stiffness: 300 }}
            className="absolute top-28 left-4 right-4 z-[1100]"
          >
            <div className="glass-card p-4 border-l-4 border-primary shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full gradient-primary flex items-center justify-center animate-bounce">
                  <Locate className="w-5 h-5 text-primary-foreground" />
                </div>
                <div>
                  <p className="font-bold text-foreground text-sm">📍 আপনার অবস্থান খুঁজছি...</p>
                  <p className="text-xs text-muted-foreground">আপনার কাছের বাসগুলো দেখানো হচ্ছে</p>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Welcome Flow: Nearest buses popup */}
      <AnimatePresence>
        {(welcomeStep === 'show-buses' || welcomeStep === 'prompt-route') && nearbyBuses.length > 0 && !selectedBus && (
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.9 }}
            transition={{ type: 'spring', damping: 22, stiffness: 280 }}
            className="absolute top-28 left-4 right-4 z-[1100]"
          >
            <div className="glass-card p-4 shadow-xl border border-border/50">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-lg">🚌</span>
                  <p className="font-bold text-foreground text-sm">কাছের Active বাসগুলো</p>
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-destructive/10 text-destructive text-[9px] font-bold uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-destructive animate-pulse" />
                    Live
                  </span>
                </div>
                <button onClick={() => setWelcomeStep('done')} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2 max-h-40 overflow-auto">
                {nearbyBuses.map((bus, idx) => (
                  <motion.button
                    key={bus.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.1 }}
                    className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-muted/80 transition-colors bg-muted/40"
                    onClick={() => {
                      setSelectedBus(bus);
                      setWelcomeStep('done');
                      mapRef.current?.flyTo({ center: [bus.longitude, bus.latitude], zoom: 15, duration: 800 });
                    }}
                  >
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      getSeatColor(bus.seat_status) === 'green' ? 'seat-green' :
                      getSeatColor(bus.seat_status) === 'yellow' ? 'seat-yellow' : 'seat-red'
                    }`}>
                      <Bus className="w-4 h-4" />
                    </div>
                    <div className="flex-1 text-left min-w-0">
                      <p className="font-semibold text-foreground text-xs">{bus.bus_number || 'Bus'}</p>
                      <p className="text-[10px] text-muted-foreground truncate">🛣️ {bus.routeName}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <motion.p
                        key={`dist-${bus.id}-${bus.distance.toFixed(2)}`}
                        initial={{ scale: 1.15, color: 'hsl(var(--accent))' }}
                        animate={{ scale: 1, color: 'hsl(var(--primary))' }}
                        transition={{ duration: 0.4 }}
                        className="font-bold text-sm"
                      >
                        {bus.distance.toFixed(1)} km
                      </motion.p>
                      <motion.p
                        key={`eta-${bus.id}-${bus.speed}`}
                        initial={{ opacity: 0.5 }}
                        animate={{ opacity: 1 }}
                        className="text-[10px] text-muted-foreground"
                      >
                        ~{userLocation ? calculateETA(bus.latitude, bus.longitude, userLocation.lat, userLocation.lng, bus.speed) : '?'} min
                      </motion.p>
                    </div>
                  </motion.button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Welcome Flow: Prompt to select route */}
      <AnimatePresence>
        {welcomeStep === 'prompt-route' && !selectedBus && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ type: 'spring', damping: 20, stiffness: 250, delay: 0.3 }}
            className="absolute bottom-6 left-4 right-4 z-[1100]"
          >
            <div className="glass-card p-4 shadow-xl border-l-4" style={{ borderLeftColor: 'hsl(var(--primary))' }}>
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5 text-primary" />
                </div>
                <div className="flex-1">
                  <p className="font-bold text-foreground text-sm mb-1">🎯 আপনার রুট সিলেক্ট করুন</p>
                  <p className="text-xs text-muted-foreground mb-3">উপরের route chip এ ক্লিক করে আপনার রুটের বাসগুলো দেখুন</p>
                  <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    {routesWithStops.map(route => (
                      <button
                        key={route.id}
                        onClick={() => {
                          setSelectedRoute(route.id);
                          setWelcomeStep('done');
                        }}
                        className="shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 text-primary-foreground active:scale-95"
                        style={{ background: route.color || '#6366f1' }}
                      >
                        <span className="w-2 h-2 rounded-full bg-white/40" />
                        {route.name.replace(/^R\d+ - /, '')}
                      </button>
                    ))}
                  </div>
                </div>
                <button onClick={() => setWelcomeStep('done')} className="text-muted-foreground hover:text-foreground shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
