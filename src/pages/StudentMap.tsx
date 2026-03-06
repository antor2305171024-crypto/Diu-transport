import { useEffect, useState, useRef, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { motion, AnimatePresence } from 'framer-motion';
import { Bus, Clock, Users, Navigation, LogOut, Bell, X, Star, MapPin, Gauge, Search, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getSeatColor, getSeatLabel, calculateETA, getDistanceKm, type BusLocation } from '@/lib/types';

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

function createBusIcon(seatStatus: string, speed: number | null = null, busNumber?: string) {
  const seatColorName = getSeatColor(seatStatus);
  const seatColors: Record<string, string> = { green: '#22c55e', yellow: '#eab308', red: '#ef4444' };
  const seatC = seatColors[seatColorName];
  const { color: speedC, label: speedLabel } = getSpeedColor(speed);

  return L.divIcon({
    className: 'bus-marker',
    html: `
      <div style="position:relative;width:44px;height:60px;">
        <div style="position:absolute;top:8px;left:0;width:44px;height:44px;">
          <div style="position:absolute;inset:0;border-radius:50%;background:${seatC}30;animation:bus-pulse 2s ease-in-out infinite;"></div>
          <div style="width:44px;height:44px;border-radius:50%;background:white;box-shadow:0 4px 12px ${seatC}60;display:flex;align-items:center;justify-content:center;border:3px solid ${seatC};">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${seatC}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/>
              <circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>
            </svg>
          </div>
        </div>
        <div style="position:absolute;top:0;left:50%;transform:translateX(-50%);background:${speedC};color:white;padding:1px 6px;border-radius:8px;font-size:9px;font-weight:700;white-space:nowrap;box-shadow:0 2px 4px rgba(0,0,0,0.3);line-height:14px;">
          ${speed != null && speed > 0 ? Math.round(speed) + ' km/h' : speedLabel}
        </div>
      </div>
    `,
    iconSize: [44, 60],
    iconAnchor: [22, 38],
    popupAnchor: [0, -38],
  });
}

function createStopIcon(color: string) {
  return L.divIcon({
    className: 'stop-marker',
    html: `
      <div style="width:24px;height:24px;border-radius:50%;background:${color || '#6366f1'};border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);"></div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
  });
}

export default function StudentMap() {
  const { signOut } = useAuth();
  const [buses, setBuses] = useState<BusWithDetails[]>([]);
  const [routesWithStops, setRoutesWithStops] = useState<RouteWithStops[]>([]);
  const [selectedBus, setSelectedBus] = useState<BusWithDetails | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [announcements, setAnnouncements] = useState<Array<{ id: string; title: string; message: string }>>([]);
  const [showAnnouncements, setShowAnnouncements] = useState(false);
  const [showRouteSearch, setShowRouteSearch] = useState(false);
  const [originStop, setOriginStop] = useState<string | null>(null);
  const [destinationStop, setDestinationStop] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchField, setSearchField] = useState<'origin' | 'destination'>('origin');
  const mapRef = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const stopMarkersRef = useRef<L.Marker[]>([]);
  const routePolylinesRef = useRef<L.Polyline[]>([]);
  const highlightPolylineRef = useRef<L.Polyline | null>(null);
  const hasFitBoundsRef = useRef(false);

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [23.8103, 90.4125],
      zoom: 14,
      zoomControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Get user location
  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setUserLocation({ lat: 23.8103, lng: 90.4125 })
    );
  }, []);

  // Fetch data
  useEffect(() => {
    fetchBuses();
    fetchAnnouncements();
    fetchRoutesWithStops();
    const interval = setInterval(fetchBuses, 5000);

    // Realtime: auto-refresh routes when geometry is updated
    const routesChannel = supabase
      .channel('routes-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'routes' }, () => {
        fetchRoutesWithStops();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'route_stops' }, () => {
        fetchRoutesWithStops();
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(routesChannel);
    };
  }, []);

  // Update markers when buses change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentIds = new Set(buses.map(b => b.id));

    // Remove old markers
    markersRef.current.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    });

    // Add/update markers
    buses.forEach((bus) => {
      const existing = markersRef.current.get(bus.id);
      if (existing) {
        existing.setLatLng([bus.latitude, bus.longitude]);
        existing.setIcon(createBusIcon(bus.seat_status, bus.speed, bus.bus_number));
      } else {
        const marker = L.marker([bus.latitude, bus.longitude], {
          icon: createBusIcon(bus.seat_status, bus.speed, bus.bus_number),
        }).addTo(map);
        marker.on('click', () => setSelectedBus(bus));
        markersRef.current.set(bus.id, marker);
      }
    });

    // Fit bounds once
    if (buses.length > 0 && !hasFitBoundsRef.current) {
      const bounds = L.latLngBounds(buses.map(b => [b.latitude, b.longitude] as [number, number]));
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      hasFitBoundsRef.current = true;
    }
  }, [buses]);

  // Update click handlers when selectedBus state changes
  useEffect(() => {
    buses.forEach((bus) => {
      const marker = markersRef.current.get(bus.id);
      if (marker) {
        marker.off('click');
        marker.on('click', () => setSelectedBus(bus));
      }
    });
  }, [buses]);

  const fetchBuses = async () => {
    const { data } = await supabase
      .from('bus_locations')
      .select('*, buses:bus_id(bus_number, capacity)')
      .eq('is_tracking', true);

    if (data) {
      // Fetch driver names separately since there's no FK from bus_locations to profiles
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

  // OSRM route cache to avoid repeated API calls
  const osrmCacheRef = useRef<Map<string, [number, number][]>>(new Map());

  // Parse stored GeoJSON geometry into [lat, lng][] format
  const parseStoredGeometry = (geometry: any): [number, number][] | null => {
    try {
      if (!geometry) return null;
      const geo = typeof geometry === 'string' ? JSON.parse(geometry) : geometry;
      if (geo.type === 'LineString' && Array.isArray(geo.coordinates)) {
        return geo.coordinates.map((c: [number, number]) => [c[1], c[0]] as [number, number]);
      }
      // Support simple array of [lng, lat] coordinates
      if (Array.isArray(geo) && geo.length > 0) {
        return geo.map((c: [number, number]) => [c[1], c[0]] as [number, number]);
      }
    } catch (e) {
      console.warn('Failed to parse stored geometry', e);
    }
    return null;
  };

  // Get route path: prefer stored geometry, fall back to OSRM, then straight lines
  const getRoutePath = async (route: RouteWithStops): Promise<[number, number][] | null> => {
    // 1. Try stored geometry first
    const stored = parseStoredGeometry(route.route_geometry);
    if (stored && stored.length > 1) return stored;

    // 2. Fall back to OSRM
    return fetchOSRMRoute(route.stops);
  };

  // Fetch actual road geometry from OSRM for a list of stops (with caching)
  const fetchOSRMRoute = async (stops: Array<{ latitude: number; longitude: number }>) => {
    if (stops.length < 2) return null;
    const coords = stops.map(s => `${s.longitude},${s.latitude}`).join(';');
    
    // Check cache first
    if (osrmCacheRef.current.has(coords)) {
      return osrmCacheRef.current.get(coords)!;
    }
    
    try {
      const res = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`
      );
      const data = await res.json();
      if (data.code === 'Ok' && data.routes?.[0]) {
        const path = data.routes[0].geometry.coordinates.map(
          (c: [number, number]) => [c[1], c[0]] as [number, number]
        );
        osrmCacheRef.current.set(coords, path);
        return path;
      }
    } catch (e) {
      console.warn('OSRM fetch failed, falling back to straight lines', e);
    }
    return null;
  };

  // Track previous selectedRoute to only fitBounds on change
  const prevSelectedRouteRef = useRef<string | null>(null);

  // Draw route stops and polylines on the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || routesWithStops.length === 0) return;

    let cancelled = false;
    // Track items added in THIS effect run for proper cleanup
    const localPolylines: L.Polyline[] = [];
    const localMarkers: L.Marker[] = [];

    // Clear previous
    stopMarkersRef.current.forEach(m => m.remove());
    stopMarkersRef.current = [];
    routePolylinesRef.current.forEach(p => p.remove());
    routePolylinesRef.current = [];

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

        // Draw road-following polyline: prefer stored geometry, then OSRM
        if (route.stops.length > 1 || route.route_geometry) {
          const roadPath = await getRoutePath(route);
          if (cancelled) return;
          const latlngs = roadPath || route.stops.map(s => [s.latitude, s.longitude] as [number, number]);

          if (isSelected) {
            const borderPolyline = L.polyline(latlngs, {
              color: '#ffffff',
              weight: 10,
              opacity: 0.8,
            }).addTo(map);
            localPolylines.push(borderPolyline);
            routePolylinesRef.current.push(borderPolyline);
          }

          const polyline = L.polyline(latlngs, {
            color,
            weight: isSelected ? 7 : 4,
            opacity: isSelected ? 1 : 0.7,
            dashArray: roadPath ? undefined : '10, 8',
          }).addTo(map);
          localPolylines.push(polyline);
          routePolylinesRef.current.push(polyline);
        }

        if (cancelled) return;

        route.stops.forEach((stop, idx) => {
          const marker = L.marker([stop.latitude, stop.longitude], { icon: createStopIcon(color) }).addTo(map);
          marker.bindPopup(`<div style="font-family:system-ui;min-width:160px;"><strong style="font-size:13px;">${stop.name}</strong><br/><span style="font-size:11px;color:#666;">${route.name}</span><br/><span style="font-size:10px;color:#999;">Stop #${stop.stop_order}</span></div>`);
          localMarkers.push(marker);
          stopMarkersRef.current.push(marker);

          if (isSelected) {
            const label = L.marker([stop.latitude, stop.longitude], {
              icon: L.divIcon({
                className: 'stop-label',
                html: `<div style="background:${color};color:white;padding:2px 8px;border-radius:12px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.3);">${idx + 1}. ${stop.name}</div>`,
                iconSize: [0, 0],
                iconAnchor: [0, 40],
              }),
            }).addTo(map);
            localMarkers.push(label);
            stopMarkersRef.current.push(label);
          }
        });
      }

      // Only fitBounds on initial load or when route selection actually changes
      const shouldFitBounds = routeSelectionChanged && (selectedRoute || !hasFitBoundsRef.current);
      if (!cancelled && shouldFitBounds) {
        const allRouteStops = routesToShow.flatMap(r => r.stops);
        if (allRouteStops.length > 0) {
          const bounds = L.latLngBounds(allRouteStops.map(s => [s.latitude, s.longitude] as [number, number]));
          map.fitBounds(bounds, { padding: [80, 80], maxZoom: 14 });
          if (!selectedRoute) hasFitBoundsRef.current = true;
        }
      }
    };

    drawRoutes();

    return () => {
      cancelled = true;
      // Remove all items added by this effect run
      localPolylines.forEach(p => p.remove());
      localMarkers.forEach(m => m.remove());
    };
  }, [routesWithStops, selectedRoute]);

  // Find nearest stop for a bus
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

  // Find nearest bus for a stop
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

  // Arrival prediction messages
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

  // All stops flattened for search
  const allStops = useMemo(() => {
    return routesWithStops.flatMap(route =>
      route.stops.map(stop => ({ ...stop, routeId: route.id, routeName: route.name, routeColor: route.color }))
    );
  }, [routesWithStops]);

  // Deduplicated stops by name — each unique stop name once, with list of routes it belongs to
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

  // Find matching routes between origin and destination (by name)
  const matchingRouteSegment = useMemo(() => {
    if (!originStop || !destinationStop) return null;

    // Find all routes containing both stop names
    const originKey = originStop.trim().toLowerCase();
    const destKey = destinationStop.trim().toLowerCase();

    let bestMatch: { routeName: string; routeColor: string; stops: Array<{ id: string; name: string; latitude: number; longitude: number; stop_order: number }>; origin: { name: string; latitude: number; longitude: number }; destination: { name: string; latitude: number; longitude: number } } | null = null;

    for (const route of routesWithStops) {
      const originIdx = route.stops.findIndex(s => s.name.trim().toLowerCase() === originKey);
      const destIdx = route.stops.findIndex(s => s.name.trim().toLowerCase() === destKey);
      if (originIdx !== -1 && destIdx !== -1) {
        const start = Math.min(originIdx, destIdx);
        const end = Math.max(originIdx, destIdx);
        const segmentStops = route.stops.slice(start, end + 1);
        // Pick shortest segment if multiple routes match
        if (!bestMatch || segmentStops.length < bestMatch.stops.length) {
          bestMatch = {
            routeName: route.name,
            routeColor: route.color || '#6366f1',
            stops: segmentStops,
            origin: route.stops[originIdx],
            destination: route.stops[destIdx],
          };
        }
      }
    }

    if (bestMatch) return bestMatch;

    // No direct route found
    const originData = uniqueStops.find(s => s.name.trim().toLowerCase() === originKey);
    const destData = uniqueStops.find(s => s.name.trim().toLowerCase() === destKey);
    if (!originData || !destData) return null;

    return {
      routeName: 'Direct',
      routeColor: '#f59e0b',
      stops: [
        { id: 'origin', name: originData.name, latitude: originData.latitude, longitude: originData.longitude, stop_order: 0 },
        { id: 'dest', name: destData.name, latitude: destData.latitude, longitude: destData.longitude, stop_order: 1 },
      ],
      origin: originData,
      destination: destData,
    };
  }, [originStop, destinationStop, routesWithStops, uniqueStops]);

  // Draw highlighted route segment
  useEffect(() => {
    const map = mapRef.current;
    if (highlightPolylineRef.current) {
      highlightPolylineRef.current.remove();
      highlightPolylineRef.current = null;
    }
    if (!map || !matchingRouteSegment || matchingRouteSegment.stops.length < 2) return;

    let cancelled = false;
    const drawHighlight = async () => {
      const roadPath = await fetchOSRMRoute(matchingRouteSegment.stops);
      if (cancelled) return;
      const latlngs = roadPath || matchingRouteSegment.stops.map(s => [s.latitude, s.longitude] as [number, number]);
      const polyline = L.polyline(latlngs, {
        color: '#f59e0b',
        weight: 7,
        opacity: 1,
      }).addTo(map);
      highlightPolylineRef.current = polyline;
      map.fitBounds(polyline.getBounds(), { padding: [80, 80], maxZoom: 15 });
    };
    drawHighlight();
    return () => { cancelled = true; };
  }, [matchingRouteSegment]);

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
      {/* Map container */}
      <div ref={mapContainerRef} className="h-full w-full z-0" />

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
              <Search className="w-5 h-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="relative rounded-xl"
              onClick={() => { setShowAnnouncements(!showAnnouncements); setShowRouteSearch(false); }}
            >
              <Bell className="w-5 h-5" />
              {announcements.length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full gradient-danger text-[10px] text-primary-foreground flex items-center justify-center">
                  {announcements.length}
                </span>
              )}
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

      {/* Announcements panel */}
      <AnimatePresence>
        {showAnnouncements && (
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
        )}
      </AnimatePresence>

      {/* Route search panel */}
      <AnimatePresence>
        {showRouteSearch && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="absolute top-20 left-4 right-4 z-[1000] glass-card p-4"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-foreground text-sm">🗺️ Route Search</h3>
              <button onClick={() => {
                setShowRouteSearch(false);
                setOriginStop(null);
                setDestinationStop(null);
                setSearchQuery('');
                if (highlightPolylineRef.current) {
                  highlightPolylineRef.current.remove();
                  highlightPolylineRef.current = null;
                }
              }}>
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>

            <div className="flex items-center gap-2 mb-3">
              <button
                onClick={() => { setSearchField('origin'); setSearchQuery(''); }}
                className={`flex-1 text-left px-3 py-2 rounded-xl text-xs border transition-colors ${
                  searchField === 'origin' ? 'border-primary bg-primary/10' : 'border-border bg-muted'
                }`}
              >
                <span className="text-muted-foreground block text-[10px] mb-0.5">From</span>
                <span className="text-foreground font-medium">
                  {originStop || 'Select start'}
                </span>
              </button>
              <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
              <button
                onClick={() => { setSearchField('destination'); setSearchQuery(''); }}
                className={`flex-1 text-left px-3 py-2 rounded-xl text-xs border transition-colors ${
                  searchField === 'destination' ? 'border-primary bg-primary/10' : 'border-border bg-muted'
                }`}
              >
                <span className="text-muted-foreground block text-[10px] mb-0.5">To</span>
                <span className="text-foreground font-medium">
                  {destinationStop || 'Select end'}
                </span>
              </button>
            </div>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${searchField === 'origin' ? 'starting' : 'destination'} stop...`}
              className="w-full px-3 py-2 rounded-xl bg-muted text-foreground text-xs border border-border focus:outline-none focus:border-primary mb-2"
            />

            <div className="max-h-40 overflow-auto space-y-1">
              {filteredStops.map(stop => (
                <button
                  key={stop.name}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors hover:bg-primary/10 flex items-center gap-2 ${
                    (searchField === 'origin' && originStop === stop.name) || (searchField === 'destination' && destinationStop === stop.name)
                      ? 'bg-primary/20 text-primary font-semibold' : 'text-foreground'
                  }`}
                  onClick={() => {
                    if (searchField === 'origin') {
                      setOriginStop(stop.name);
                      setSearchField('destination');
                    } else {
                      setDestinationStop(stop.name);
                    }
                    setSearchQuery('');
                  }}
                >
                  <MapPin className="w-3 h-3 text-muted-foreground shrink-0" />
                  <span className="flex-1">{stop.name}</span>
                  <div className="flex gap-1">
                    {stop.routes.map(r => (
                      <span key={r.id} className="px-1.5 py-0.5 rounded-full text-[9px] font-medium text-primary-foreground" style={{ background: r.color || '#6366f1' }}>
                        {r.name.replace(/^R\d+ - /, '').substring(0, 8)}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>

            {matchingRouteSegment && (
              <div className="mt-3 p-3 rounded-xl bg-muted border border-border">
                <div className="flex items-center gap-2 mb-1">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  <span className="text-xs font-semibold text-foreground">
                    {matchingRouteSegment.routeName === 'Direct' ? 'No direct route found' : `Via ${matchingRouteSegment.routeName}`}
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground mb-1">
                  {matchingRouteSegment.stops.length} stops • {getDistanceKm(
                    matchingRouteSegment.origin.latitude, matchingRouteSegment.origin.longitude,
                    matchingRouteSegment.destination.latitude, matchingRouteSegment.destination.longitude
                  ).toFixed(1)} km (approx)
                </p>
                {matchingRouteSegment.routeName !== 'Direct' && (
                  <p className="text-[10px] text-muted-foreground">
                    {matchingRouteSegment.stops.map(s => s.name).join(' → ')}
                  </p>
                )}

                {/* Live bus distances to origin & destination */}
                {buses.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-border space-y-1">
                    {(() => {
                      const nearestToOrigin = findNearestBusForStop(matchingRouteSegment.origin.latitude, matchingRouteSegment.origin.longitude);
                      const nearestToDest = findNearestBusForStop(matchingRouteSegment.destination.latitude, matchingRouteSegment.destination.longitude);
                      return (
                        <>
                          {nearestToOrigin && (
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <Bus className="w-3 h-3 text-primary shrink-0" />
                              <span className="text-muted-foreground">Nearest bus to <span className="font-medium text-foreground">{matchingRouteSegment.origin.name}</span>:</span>
                              <span className="font-semibold text-primary ml-auto">{nearestToOrigin.bus_number} — {nearestToOrigin.distance.toFixed(1)} km</span>
                            </div>
                          )}
                          {nearestToDest && (
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <Bus className="w-3 h-3 text-primary shrink-0" />
                              <span className="text-muted-foreground">Nearest bus to <span className="font-medium text-foreground">{matchingRouteSegment.destination.name}</span>:</span>
                              <span className="font-semibold text-primary ml-auto">{nearestToDest.bus_number} — {nearestToDest.distance.toFixed(1)} km</span>
                            </div>
                          )}
                          {!nearestToOrigin && !nearestToDest && (
                            <p className="text-[10px] text-muted-foreground">No active buses right now</p>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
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
    </div>
  );
}
