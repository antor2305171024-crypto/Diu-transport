import { useEffect, useState, useRef, useCallback } from 'react';
import HelpChat from '@/components/HelpChat';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { supabase } from '@/integrations/supabase/client';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { motion, AnimatePresence } from 'framer-motion';
import { Bus, Power, PowerOff, Navigation, Wifi, WifiOff, ChevronRight, KeyRound, Locate, Layers, LogOut } from 'lucide-react';
import { SEAT_STATUSES } from '@/lib/types';
import { toast } from 'sonner';
import SpaceBackground from '@/components/SpaceBackground';
import {
  MAPBOX_TOKEN,
  MAPBOX_STYLE,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  getRoutePath,
} from '@/lib/routeService';
import {
  ensureLocationPermission,
  getCurrentPosition as nativeGetCurrentPosition,
  watchPosition as nativeWatchPosition,
  isNative,
  type WatchHandle,
} from '@/lib/nativeGeolocation';

interface BusOption {
  id: string;
  bus_number: string;
  capacity: number;
}

interface RouteOption {
  id: string;
  name: string;
  color: string | null;
}

type DriverStep = 'select' | 'locating' | 'tracking';

export default function DriverApp() {
  const navigate = useNavigate();
  // Selection state
  const [step, setStep] = useState<DriverStep>('select');
  const [buses, setBuses] = useState<BusOption[]>([]);
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [selectedBusId, setSelectedBusId] = useState<string>('');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [busNumberInput, setBusNumberInput] = useState<string>('');
  const [busPasswordInput, setBusPasswordInput] = useState<string>('');
  const [busDropdownOpen, setBusDropdownOpen] = useState(false);
  const [showDriverWelcome, setShowDriverWelcome] = useState(false);
  const [isSatellite, setIsSatellite] = useState(false);
  // Tracking state
  const [isTracking, setIsTracking] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [seatStatus, setSeatStatus] = useState('empty');
  const seatStatusRef = useRef(seatStatus);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const watchHandleRef = useRef<WatchHandle | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const userMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const stopMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const routeSourceIdRef = useRef<string | null>(null);
  const stopsDataRef = useRef<{ latitude: number; longitude: number }[]>([]);
  const sendLocationRef = useRef<((lat: number, lng: number, s?: string) => Promise<void>) | null>(null);
  const isTrackingRef = useRef(false);

  // Keep ref in sync with state so visibility handler can read latest value
  useEffect(() => { isTrackingRef.current = isTracking; }, [isTracking]);

  // Fetch buses and routes on mount + cleanup on unload
  useEffect(() => {
    fetchOptions();

    // When driver closes/refreshes tab, stop tracking so students don't see stale bus
    const handleBeforeUnload = () => {
      if (isTracking && selectedBusId && busPasswordInput.trim()) {
        const body = JSON.stringify({
          bus_id: selectedBusId,
          bus_password: busPasswordInput.trim(),
          route_id: selectedRouteId || null,
          latitude: currentLocation?.lat || 0,
          longitude: currentLocation?.lng || 0,
          seat_status: seatStatus,
          is_tracking: false,
        });
        const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/update-bus-location`;
        // Use fetch with keepalive for reliable delivery during page unload
        fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body,
          keepalive: true,
        }).catch(() => {});
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      cleanup();
    };
  }, [isTracking, selectedBusId, busPasswordInput, selectedRouteId, currentLocation, seatStatus]);

  // Resume tracking immediately when app returns from background / screen unlock.
  // On native (Capacitor) the watchPosition keeps running in background, but we
  // still refresh + restart the interval here so web users also recover quickly.
  useEffect(() => {
    const handleVisibility = async () => {
      if (document.visibilityState !== 'visible') return;
      if (!isTrackingRef.current) return;

      // Immediately grab fresh GPS and send to server
      try {
        const pos = await nativeGetCurrentPosition({ highAccuracy: true, timeout: 8000 });
        setCurrentLocation({ lat: pos.lat, lng: pos.lng });
        sendLocationRef.current?.(pos.lat, pos.lng);
      } catch { /* ignore */ }

      // Restart the interval if it was throttled/killed by OS
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = setInterval(async () => {
        try {
          const p = await nativeGetCurrentPosition({ highAccuracy: true });
          sendLocationRef.current?.(p.lat, p.lng);
        } catch { /* ignore */ }
      }, 5000);

      // Restart watchPosition in case OS killed it
      if (watchHandleRef.current) {
        await watchHandleRef.current.stop();
        watchHandleRef.current = null;
      }
      watchHandleRef.current = await nativeWatchPosition(
        (pos) => setCurrentLocation({ lat: pos.lat, lng: pos.lng }),
        (err) => console.error('GPS error:', err),
        { highAccuracy: true },
      );
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const cleanup = () => {
    if (watchHandleRef.current) {
      void watchHandleRef.current.stop();
      watchHandleRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const fetchOptions = async () => {
    const [{ data: busData, error: busError }, { data: routeData }] = await Promise.all([
      supabase.functions.invoke('list-buses', { body: {} }),
      supabase.from('routes').select('id, name, color').eq('is_active', true),
    ]);

    if (!busError && Array.isArray(busData)) {
      const sortedBuses = [...busData].sort((a, b) => {
        const numA = parseInt(String(a.bus_number).replace(/\D/g, '')) || 0;
        const numB = parseInt(String(b.bus_number).replace(/\D/g, '')) || 0;
        return numA - numB;
      });
      setBuses(sortedBuses as BusOption[]);
    }

    if (routeData) {
      const sorted = routeData.sort((a, b) => {
        const numA = parseInt(a.name.replace(/\D/g, '')) || 0;
        const numB = parseInt(b.name.replace(/\D/g, '')) || 0;
        return numA - numB;
      });
      setRoutes(sorted);
    }
  };

  // === LOCATING STEP: Get GPS, show animation, then move to tracking ===
  useEffect(() => {
    if (step !== 'locating') return;

    const timeout = setTimeout(() => {
      // If GPS takes too long, go to tracking anyway with default center
      setStep('tracking');
    }, 10000);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timeout);
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCurrentLocation(loc);
        // Brief delay so the user sees the "found" animation
        setTimeout(() => setStep('tracking'), 1200);
      },
      () => {
        clearTimeout(timeout);
        // GPS failed — go to tracking with default center
        setTimeout(() => setStep('tracking'), 800);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );

    return () => clearTimeout(timeout);
  }, [step]);

  // Initialize map when entering tracking step
  useEffect(() => {
    if (step !== 'tracking' || !mapContainerRef.current || mapRef.current) return;

    const center: [number, number] = currentLocation
      ? [currentLocation.lng, currentLocation.lat]
      : DEFAULT_CENTER;

    mapboxgl.accessToken = MAPBOX_TOKEN;
    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: MAPBOX_STYLE,
      center,
      zoom: currentLocation ? 15 : DEFAULT_ZOOM,
    });
    map.addControl(new mapboxgl.NavigationControl(), 'top-right');
    let initialLoadDone = false;
    map.on('load', () => {
      initialLoadDone = true;
      setMapLoaded(true);
    });
    // Re-render layers after style toggle (satellite/streets) — skip initial load
    map.on('style.load', () => {
      if (!initialLoadDone) return;
      if (routeSourceIdRef.current) {
        if (map.getLayer(routeSourceIdRef.current + '-border')) map.removeLayer(routeSourceIdRef.current + '-border');
        if (map.getLayer(routeSourceIdRef.current)) map.removeLayer(routeSourceIdRef.current);
        if (map.getSource(routeSourceIdRef.current)) map.removeSource(routeSourceIdRef.current);
        routeSourceIdRef.current = null;
      }
      stopMarkersRef.current.forEach(m => m.remove());
      stopMarkersRef.current = [];
      if (userMarkerRef.current) { userMarkerRef.current.remove(); userMarkerRef.current = null; }
      setMapLoaded(false);
      setTimeout(() => setMapLoaded(true), 100);
    });
    mapRef.current = map;

    return () => {
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
      setMapLoaded(false);
    };
  }, [step]);

  // Show welcome dialog when entering tracking step
  useEffect(() => {
    if (step === 'tracking') {
      setShowDriverWelcome(true);
    }
  }, [step]);

  // Auto-start tracking as soon as map is loaded in tracking step
  const autoTrackStarted = useRef(false);
  useEffect(() => {
    if (step === 'tracking' && mapLoaded && !isTracking && !autoTrackStarted.current) {
      autoTrackStarted.current = true;
      startTracking();
    }
  }, [step, mapLoaded, isTracking]);

  // Draw route + stops on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !selectedRouteId) return;

    let cancelled = false;

    const drawRoute = async () => {
      const [{ data: routeData }, { data: stopsData }] = await Promise.all([
        supabase.from('routes').select('*').eq('id', selectedRouteId).single(),
        supabase.from('route_stops').select('*').eq('route_id', selectedRouteId).order('stop_order'),
      ]);
      if (cancelled || !routeData) return;

      const color = routeData.color || '#3B82F6';
      const stops = stopsData || [];

      // Clear old
      if (routeSourceIdRef.current) {
        if (map.getLayer(routeSourceIdRef.current + '-border')) map.removeLayer(routeSourceIdRef.current + '-border');
        if (map.getLayer(routeSourceIdRef.current)) map.removeLayer(routeSourceIdRef.current);
        if (map.getSource(routeSourceIdRef.current)) map.removeSource(routeSourceIdRef.current);
      }
      stopMarkersRef.current.forEach(m => m.remove());
      stopMarkersRef.current = [];

      // Draw route path
      if (stops.length > 1 || routeData.route_geometry) {
        const result = await getRoutePath(routeData.route_geometry, stops);
        if (cancelled || !result) return;

        const sourceId = `driver-route-${routeData.id}`;
        routeSourceIdRef.current = sourceId;

        map.addSource(sourceId, {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: result.path } },
        });
        map.addLayer({
          id: sourceId + '-border',
          type: 'line',
          source: sourceId,
          paint: { 'line-color': '#ffffff', 'line-width': 10, 'line-opacity': 0.4 },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
        map.addLayer({
          id: sourceId,
          type: 'line',
          source: sourceId,
          paint: { 'line-color': color, 'line-width': 6, 'line-opacity': 0.9 },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
      }

      // Draw stops
      stops.forEach((stop: any, idx: number) => {
        const dotEl = document.createElement('div');
        dotEl.innerHTML = `<div style="width:14px;height:14px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);"></div>`;
        const dotMarker = new mapboxgl.Marker({ element: dotEl, anchor: 'center' })
          .setLngLat([stop.longitude, stop.latitude])
          .addTo(map);
        const popup = new mapboxgl.Popup({ offset: 10 }).setHTML(`
          <div style="font-family:'Plus Jakarta Sans',system-ui;">
            <strong style="font-size:13px;">${stop.name}</strong><br/>
            <span style="font-size:10px;color:#666;">Stop #${stop.stop_order}</span>
          </div>
        `);
        dotMarker.setPopup(popup);
        stopMarkersRef.current.push(dotMarker);

        const labelEl = document.createElement('div');
        labelEl.innerHTML = `<div style="background:${color};color:white;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.25);font-family:'Plus Jakarta Sans',system-ui;">${idx + 1}. ${stop.name}</div>`;
        const label = new mapboxgl.Marker({ element: labelEl, anchor: 'bottom', offset: [0, -10] })
          .setLngLat([stop.longitude, stop.latitude])
          .addTo(map);
        stopMarkersRef.current.push(label);
      });

      // Save stop coords for later re-fit when driver location arrives
      stopsDataRef.current = stops.map((s: any) => ({ latitude: s.latitude, longitude: s.longitude }));

      // Fit bounds: all stops + driver live location (if available)
      const allPoints = [...stopsDataRef.current];
      const loc = currentLocation;
      const bounds = new mapboxgl.LngLatBounds();
      allPoints.forEach(s => bounds.extend([s.longitude, s.latitude]));
      if (loc) bounds.extend([loc.lng, loc.lat]);

      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, {
          padding: { top: 100, bottom: 120, left: 80, right: 80 },
          maxZoom: 14,
          duration: 800,
        });
      }
    };

    drawRoute();
    return () => { cancelled = true; };
  }, [selectedRouteId, mapLoaded]);

  // Update user location marker + re-fit bounds on first fix
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !currentLocation) return;

    if (userMarkerRef.current) {
      // Just update position — do NOT re-fit on every GPS update
      userMarkerRef.current.setLngLat([currentLocation.lng, currentLocation.lat]);
      return;
    }

    const el = document.createElement('div');
    el.style.zIndex = '999';
    el.innerHTML = `
      <div style="position:relative;width:80px;height:80px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:-10px;border-radius:50%;background:rgba(185,28,28,0.18);animation:user-loc-wave 2.5s ease-out infinite;"></div>
        <div style="position:absolute;inset:0;border-radius:50%;background:rgba(185,28,28,0.15);animation:user-loc-wave 2.5s ease-out 0.7s infinite;"></div>
        <div style="position:absolute;inset:12px;border-radius:50%;background:rgba(185,28,28,0.12);animation:user-loc-wave 2.5s ease-out 1.4s infinite;"></div>
        <div style="position:absolute;inset:22px;border-radius:50%;background:rgba(153,27,27,0.14);animation:user-loc-glow 2s ease-in-out infinite;"></div>
        <div style="width:20px;height:20px;border-radius:50%;background:linear-gradient(135deg,#b91c1c,#7f1d1d);border:3.5px solid white;box-shadow:0 0 16px rgba(185,28,28,0.7),0 0 32px rgba(153,27,27,0.4),0 2px 6px rgba(0,0,0,0.2);position:relative;z-index:2;"></div>
      </div>
    `;

    const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
      .setLngLat([currentLocation.lng, currentLocation.lat])
      .addTo(map);
    userMarkerRef.current = marker;

    // First GPS fix — fit bounds to show all stops + driver location together
    const stops = stopsDataRef.current;
    const bounds = new mapboxgl.LngLatBounds();
    stops.forEach(s => bounds.extend([s.longitude, s.latitude]));
    bounds.extend([currentLocation.lng, currentLocation.lat]);

    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, {
        padding: { top: 100, bottom: 120, left: 80, right: 80 },
        maxZoom: 14,
        duration: 900,
      });
    }
  }, [currentLocation, mapLoaded]);

  const selectedBus = buses.find(b => b.id === selectedBusId);
  const selectedRoute = routes.find(r => r.id === selectedRouteId);

  const sendLocation = useCallback(async (lat: number, lng: number, overrideSeatStatus?: string) => {
    if (!selectedBusId) return;
    const statusToSend = overrideSeatStatus ?? seatStatusRef.current;
    await supabase.functions.invoke('update-bus-location', {
      body: {
        bus_id: selectedBusId,
        bus_password: busPasswordInput.trim(),
        route_id: selectedRouteId || null,
        latitude: lat,
        longitude: lng,
        seat_status: statusToSend,
        driver_name: selectedBus?.bus_number || 'Driver',
        is_tracking: true,
        speed: 0,
      },
    });
    setLastUpdate(new Date());
  }, [selectedBusId, selectedRouteId, selectedBus, busPasswordInput]);
  // Keep ref in sync so interval always uses latest sendLocation
  sendLocationRef.current = sendLocation;

  const startTracking = async () => {
    // Request native permission first (only matters on Android/iOS app)
    const granted = await ensureLocationPermission();
    if (!granted) {
      toast.error('GPS পারমিশন দিন। লোকেশন অ্যাক্সেস চালু করুন।');
      return;
    }

    try {
      const pos = await nativeGetCurrentPosition({ highAccuracy: true, timeout: 10000 });

      setCurrentLocation({ lat: pos.lat, lng: pos.lng });
      await sendLocation(pos.lat, pos.lng);
      setIsTracking(true);
      toast.success(
        isNative()
          ? 'ট্র্যাকিং চালু হয়েছে! ফোন লক করলেও চলবে।'
          : 'ট্র্যাকিং চালু হয়েছে!',
      );

      // Continuous watch — on native this keeps running when screen is locked
      watchHandleRef.current = await nativeWatchPosition(
        (p) => setCurrentLocation({ lat: p.lat, lng: p.lng }),
        (err) => console.error('GPS error:', err),
        { highAccuracy: true },
      );

      // Periodic push every 5s (works on both web & native)
      intervalRef.current = setInterval(async () => {
        try {
          const p = await nativeGetCurrentPosition({ highAccuracy: true });
          sendLocationRef.current?.(p.lat, p.lng);
        } catch { /* ignore transient errors */ }
      }, 5000);
    } catch {
      toast.error('GPS পারমিশন দিন। লোকেশন অ্যাক্সেস চালু করুন।');
    }
  };

  const stopTracking = async () => {
    cleanup();
    if (selectedBusId) {
      await supabase.functions.invoke('update-bus-location', {
        body: {
          bus_id: selectedBusId,
          bus_password: busPasswordInput.trim(),
          route_id: selectedRouteId || null,
          latitude: currentLocation?.lat || 0,
          longitude: currentLocation?.lng || 0,
          seat_status: seatStatus,
          is_tracking: false,
        },
      });
    }
    setIsTracking(false);
  };

  const updateSeatStatus = async (status: string) => {
    setSeatStatus(status);
    seatStatusRef.current = status;
    if (isTracking && currentLocation) {
      await sendLocation(currentLocation.lat, currentLocation.lng, status);
    }
    toast.success('সিট স্ট্যাটাস আপডেট হয়েছে');
  };

  const seatColorClass = (status: string) => {
    const found = SEAT_STATUSES.find(s => s.value === status);
    if (!found) return '';
    return found.color === 'green' ? 'seat-green border' :
           found.color === 'yellow' ? 'seat-yellow border' : 'seat-red border';
  };

  const centerOnMe = () => {
    if (currentLocation && mapRef.current) {
      mapRef.current.flyTo({ center: [currentLocation.lng, currentLocation.lat], zoom: 16 });
    }
  };

  const handleStartDriving = async () => {
    const trimmed = busNumberInput.trim();
    if (!trimmed) { toast.error('বাস নম্বর দিন'); return; }
    if (!busPasswordInput.trim()) { toast.error('বাসের পাসওয়ার্ড দিন'); return; }
    if (!selectedRouteId) { toast.error('রুট সিলেক্ট করুন'); return; }

    const { data: verifyResult, error: verifyError } = await supabase.functions.invoke('verify-bus-password', {
      body: { bus_number: trimmed, password: busPasswordInput.trim() },
    });

    if (verifyError) {
      const errorPayload = typeof verifyError === 'object' && verifyError && 'context' in verifyError
        ? await (verifyError as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json?.().catch(() => null)
        : null;

      if (errorPayload?.error === 'Bus not found') {
        toast.error('এই নম্বরের কোনো বাস পাওয়া যায়নি। অ্যাডমিনের সাথে যোগাযোগ করুন।');
        return;
      }

      toast.error('❌ ভুল পাসওয়ার্ড! সঠিক পাসওয়ার্ড দিন।');
      return;
    }

    if (!verifyResult?.verified || !verifyResult?.bus_id) {
      toast.error('❌ ভুল পাসওয়ার্ড! সঠিক পাসওয়ার্ড দিন।');
      return;
    }

    const resolvedBusId = verifyResult.bus_id;

    // Check if bus is already being tracked
    const { data: activeLoc } = await supabase
      .from('bus_locations')
      .select('id, driver_name')
      .eq('bus_id', resolvedBusId)
      .eq('is_tracking', true)
      .maybeSingle();

    if (activeLoc) {
      // Just show info that tracking will be taken over - don't block access
      toast.info(`এই বাসের ট্র্যাকিং ইতিমধ্যে চালু আছে। আপনি এখন নিয়ন্ত্রণ নিচ্ছেন।`);
    }

    // Directly start the journey
    setSelectedBusId(resolvedBusId);
    setStep('locating');
  };

  const handleBack = async () => {
    if (isTracking) await stopTracking();
    // Clean up map
    if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
    userMarkerRef.current = null;
    stopMarkersRef.current = [];
    routeSourceIdRef.current = null;
    autoTrackStarted.current = false;
    setStep('select');
    setIsTracking(false);
    setCurrentLocation(null);
    setMapLoaded(false);
    setShowDriverWelcome(false);
  };

  // === LOCATING SCREEN ===
  if (step === 'locating') {
    return (
      <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
        {/* Dark animated background */}
        <div className="fixed inset-0 -z-10 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-[hsl(222,47%,6%)] via-[hsl(230,35%,12%)] to-[hsl(250,30%,10%)]" />
          <motion.div
            animate={{ scale: [1, 1.3, 1], opacity: [0.3, 0.5, 0.3] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] rounded-full bg-gradient-to-br from-[hsl(217,91%,60%/0.25)] to-[hsl(262,83%,58%/0.15)] blur-3xl"
          />
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center gap-6 text-center px-8"
        >
          {/* Pulsing radar animation */}
          <div className="relative w-32 h-32 flex items-center justify-center">
            <motion.div
              animate={{ scale: [1, 2.5], opacity: [0.4, 0] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeOut' }}
              className="absolute w-20 h-20 rounded-full border-2 border-[hsl(var(--primary)/0.5)]"
            />
            <motion.div
              animate={{ scale: [1, 2.5], opacity: [0.4, 0] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeOut', delay: 0.6 }}
              className="absolute w-20 h-20 rounded-full border-2 border-[hsl(var(--primary)/0.3)]"
            />
            <motion.div
              animate={{ scale: [1, 2.5], opacity: [0.4, 0] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeOut', delay: 1.2 }}
              className="absolute w-20 h-20 rounded-full border-2 border-[hsl(var(--primary)/0.2)]"
            />
            {/* Center dot */}
            <motion.div
              animate={{ scale: [1, 1.15, 1] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
              className="w-10 h-10 rounded-full bg-gradient-to-br from-[hsl(var(--primary))] to-[hsl(var(--accent))] shadow-[0_0_30px_hsl(var(--primary)/0.5)] flex items-center justify-center z-10"
            >
              <Navigation className="w-5 h-5 text-white" />
            </motion.div>
          </div>

          {/* Text */}
          <div className="space-y-2">
            <motion.h2
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="text-xl font-bold text-white"
            >
              {currentLocation ? '📍 অবস্থান পাওয়া গেছে!' : 'আপনার অবস্থান খুঁজছি...'}
            </motion.h2>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="text-white/50 text-sm"
            >
              {currentLocation ? 'ম্যাপ প্রস্তুত হচ্ছে' : 'GPS সিগন্যাল প্রসেস হচ্ছে'}
            </motion.p>
          </div>

          {/* Loading dots */}
          {!currentLocation && (
            <div className="flex gap-1.5">
              {[0, 1, 2].map(i => (
                <motion.div
                  key={i}
                  animate={{ opacity: [0.3, 1, 0.3] }}
                  transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
                  className="w-2 h-2 rounded-full bg-[hsl(var(--primary))]"
                />
              ))}
            </div>
          )}
        </motion.div>
      </div>
    );
  }

  // === SELECTION SCREEN ===
  if (step === 'select') {
    return (
      <div className="min-h-screen flex relative overflow-hidden">
        <SpaceBackground />

        {/* Left - Branding (desktop only) */}
        <div className="hidden lg:flex lg:w-1/2 relative items-center justify-center p-12">
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 text-center max-w-lg"
          >
            {/* Logo */}
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 200, damping: 15, delay: 0.2 }}
              className="relative mx-auto mb-10 w-24 h-24"
            >
              <div className="absolute inset-0 rounded-[2rem] bg-[#0a1628] opacity-20 blur-xl animate-pulse" />
              <div className="relative w-36 h-36 rounded-[2rem] bg-[#0a1628] flex items-center justify-center shadow-2xl">
                <img src="/university-bus.png" alt="UniTrack" className="w-24 h-24 object-contain" />
              </div>
            </motion.div>

            <h1 className="text-5xl font-extrabold text-white mb-4 tracking-tight">
              Uni<span className="bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] bg-clip-text text-transparent">Track</span>
            </h1>
            <p className="text-white/50 text-lg leading-relaxed mb-12">
              Driver panel — real-time GPS tracking, seat status management & route navigation for campus buses
            </p>

            {/* Feature pills */}
            <div className="grid grid-cols-2 gap-3">
              {[
                { icon: Navigation, label: 'Live GPS Tracking', color: 'from-emerald-400 to-teal-500' },
                { icon: Bus, label: 'Seat Management', color: 'from-amber-400 to-orange-500' },
                { icon: Wifi, label: 'Real-time Sync', color: 'from-sky-400 to-blue-600' },
                { icon: Power, label: 'One-tap Start', color: 'from-violet-400 to-purple-600' },
              ].map((f, i) => (
                <motion.div
                  key={f.label}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5 + i * 0.1, duration: 0.5 }}
                  className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/[0.06] border border-white/[0.08] backdrop-blur-sm"
                >
                  <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${f.color} flex items-center justify-center flex-shrink-0`}>
                    <f.icon className="w-4 h-4 text-white" />
                  </div>
                  <span className="text-white/70 text-sm font-medium">{f.label}</span>
                </motion.div>
              ))}
            </div>

          </motion.div>
        </div>

        {/* Right - Form */}
        <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="w-full max-w-lg"
          >
            {/* Compact Logo header */}
            <div className="flex items-center gap-3 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-extrabold text-white tracking-tight leading-none">
                  Uni<span className="bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] bg-clip-text text-transparent">Track</span>
                </h1>
                <p className="text-white/40 text-xs mt-0.5">Driver Panel</p>
              </div>
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 15 }}
                className="relative"
              >
                <motion.div
                  animate={{ y: [0, -6, 0] }}
                  transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute -top-8 left-1/2 -translate-x-1/2 w-8 h-8 rounded-xl bg-gradient-to-br from-[hsl(var(--primary)/0.15)] to-[hsl(var(--accent)/0.1)] border border-white/[0.06] flex items-center justify-center backdrop-blur-sm"
                >
                  <Navigation className="w-4 h-4 text-[hsl(var(--primary))]" />
                </motion.div>
                <div className="w-12 h-12 rounded-xl bg-[#0a1628] flex items-center justify-center shadow-lg">
                  <img src="/university-bus.png" alt="UniTrack" className="w-8 h-8 object-contain" />
                </div>
              </motion.div>
            </div>
            </div>

            {/* Form card */}
            <div className="rounded-2xl bg-white/[0.07] border border-white/[0.1] backdrop-blur-xl p-5 shadow-2xl">
              <div className="mb-4">
                <h2 className="text-xl font-bold text-white mb-0.5">যাত্রা শুরু করুন</h2>
                <p className="text-white/40 text-xs">বাস নম্বর ও রুট দিয়ে যাত্রা শুরু করুন</p>
              </div>

              {/* 2-column grid: [Bus Number | Password] top row, [Driver Name | Route] bottom row */}
              <div className="grid grid-cols-2 gap-3">

                {/* Col 1 Row 1: Bus number */}
                <div className="space-y-1 relative">
                  <label className="text-white/60 text-[10px] font-medium uppercase tracking-wider flex items-center gap-1.5">
                    <Bus className="w-3 h-3" /> বাস নম্বর
                  </label>
                  <Select value={busNumberInput} onValueChange={(val) => setBusNumberInput(val)}>
                    <SelectTrigger className="h-10 rounded-xl bg-white/[0.06] border-white/[0.1] text-white focus:border-[hsl(var(--primary))] text-sm transition-all [&>span]:text-white/50">
                      <SelectValue placeholder="বাস বেছে নিন..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {buses.map(bus => (
                          <SelectItem key={bus.id} value={bus.bus_number}>
                            <span className="flex items-center gap-2">
                              <span>🚌</span>
                              <span className="font-medium">{bus.bus_number}</span>
                            </span>
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>

                  {/* Col 1 Row 2: Driver name (optional) */}
                  <div className="pt-2 space-y-1">
                    <label className="text-white/60 text-[10px] font-medium uppercase tracking-wider flex items-center gap-1.5">
                      <Navigation className="w-3 h-3" /> চালকের নাম <span className="text-white/30 normal-case">(ঐচ্ছিক)</span>
                    </label>
                    <Input
                      placeholder="আপনার নাম লিখুন"
                      className="h-10 rounded-xl bg-white/[0.06] border-white/[0.1] text-white placeholder:text-white/30 focus:border-[hsl(var(--primary))] text-sm transition-all"
                      autoComplete="off"
                    />
                  </div>
                </div>

                {/* Col 2 Row 1: Password */}
                <div className="space-y-1">
                  <label className="text-white/60 text-[10px] font-medium uppercase tracking-wider flex items-center gap-1.5">
                    <KeyRound className="w-3 h-3" /> পাসওয়ার্ড
                  </label>
                  <Input
                    type="password"
                    placeholder="৪ ডিজিট"
                    value={busPasswordInput}
                    onChange={e => setBusPasswordInput(e.target.value)}
                    className="h-10 rounded-xl bg-white/[0.06] border-white/[0.1] text-white placeholder:text-white/30 focus:border-[hsl(var(--primary))] text-sm transition-all"
                    maxLength={4}
                  />

                  {/* Col 2 Row 2: Route selection */}
                  <div className="pt-2 space-y-1">
                    <label className="text-white/60 text-[10px] font-medium uppercase tracking-wider flex items-center gap-1.5">
                      <Navigation className="w-3 h-3" /> রুট সিলেক্ট
                    </label>
                    <Select value={selectedRouteId} onValueChange={setSelectedRouteId}>
                      <SelectTrigger className="h-10 rounded-xl bg-white/[0.06] border-white/[0.1] text-white focus:border-[hsl(var(--primary))] text-sm transition-all [&>span]:text-white/50">
                        <SelectValue placeholder="রুট বেছে নিন..." />
                      </SelectTrigger>
                      <SelectContent>
                        {routes.map(route => (
                          <SelectItem key={route.id} value={route.id}>
                            <span className="flex items-center gap-2">
                              <span className="w-3 h-3 rounded-full inline-block" style={{ background: route.color || '#3B82F6' }} />
                              {route.name}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Start button */}
              <Button
                onClick={handleStartDriving}
                disabled={!busNumberInput.trim() || !busPasswordInput.trim() || !selectedRouteId}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] text-white font-bold text-base hover:shadow-[0_0_30px_hsl(var(--primary)/0.4)] transition-all duration-300 border-0 mt-4"
              >
                যাত্রা শুরু করুন
                <ChevronRight className="w-5 h-5 ml-2" />
              </Button>
            </div>

            {/* Animated shimmer notice */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="mt-3 relative rounded-2xl p-[2px] overflow-hidden"
            >
              <div
                className="absolute inset-0 rounded-2xl"
                style={{
                  background: 'conic-gradient(from 0deg, hsl(var(--primary)), hsl(var(--accent)), hsl(262,83%,58%), hsl(330,80%,55%), hsl(var(--primary)))',
                  animation: 'spin 3s linear infinite',
                }}
              />
              <div
                className="absolute inset-0 rounded-2xl opacity-50"
                style={{
                  background: 'conic-gradient(from 180deg, transparent, hsl(var(--primary)/0.6), transparent)',
                  animation: 'spin 3s linear infinite',
                }}
              />
              <div className="relative rounded-[14px] bg-[hsl(222,47%,8%)] backdrop-blur-xl px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="text-xl">⚠️</span>
                  <div>
                    <h4 className="font-bold text-white text-xs mb-0.5">🚌 গুরুত্বপূর্ণ নির্দেশনা</h4>
                    <p className="text-[11px] text-white/50 leading-relaxed">
                      ছাত্র-ছাত্রীদের <span className="font-semibold text-white/80">ওঠানো ও নামানোর সময়</span> অবশ্যই গাড়ি রাস্তার পাশে নিরাপদ স্থানে থামাবেন।
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Feature pills */}
            <div className="flex flex-wrap justify-center gap-2 mt-3">
              {[
                { icon: Navigation, label: 'Live GPS' },
                { icon: Wifi, label: 'Real-time' },
                { icon: Bus, label: 'Seat Status' },
              ].map((f, i) => (
                <motion.div
                  key={f.label}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.4 + i * 0.08 }}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.08]"
                >
                  <f.icon className="w-3 h-3 text-[hsl(var(--primary))]" />
                  <span className="text-white/50 text-xs">{f.label}</span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  // === TRACKING SCREEN ===
  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="gradient-primary p-5 pb-14 rounded-b-3xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-foreground/20 backdrop-blur-sm flex items-center justify-center">
              <Bus className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="font-bold text-primary-foreground">
                {selectedBus?.bus_number || 'Bus'}
              </h1>
              <p className="text-xs text-primary-foreground/70">
                {selectedRoute?.name || 'Route'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-primary-foreground hover:bg-primary-foreground/10 rounded-xl text-xs"
              onClick={handleBack}
            >
              বাস পরিবর্তন
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-primary-foreground hover:bg-primary-foreground/10 rounded-xl w-9 h-9"
               onClick={() => { if (isTracking) stopTracking(); navigate('/'); }}
              title="বের হয়ে যান"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Status */}
        <div className="flex items-center gap-3">
          {isTracking ? (
            <Wifi className="w-5 h-5 text-primary-foreground animate-pulse" />
          ) : (
            <WifiOff className="w-5 h-5 text-primary-foreground/50" />
          )}
          <span className="text-primary-foreground/90 text-sm">
            {isTracking ? 'ট্র্যাকিং চালু আছে' : 'ট্র্যাকিং বন্ধ'}
          </span>
          {lastUpdate && (
            <span className="text-primary-foreground/50 text-xs ml-auto">
              সর্বশেষ: {lastUpdate.toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {/* Main content */}
      <div className="px-4 -mt-8 space-y-4 pb-8">
        {/* Map */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-3 relative">
          <div
            ref={mapContainerRef}
            className="w-full rounded-xl overflow-hidden"
            style={{ height: 280 }}
          />
          {/* Satellite toggle */}
          <button
            onClick={() => {
              const map = mapRef.current;
              if (!map) return;
              const newSat = !isSatellite;
              setIsSatellite(newSat);
              map.setStyle(newSat ? 'mapbox://styles/mapbox/satellite-streets-v12' : MAPBOX_STYLE);
            }}
            className="absolute top-5 left-5 w-10 h-10 rounded-full bg-background shadow-lg border border-border flex items-center justify-center hover:bg-muted active:scale-95 transition-all z-10"
            title={isSatellite ? 'Map View' : 'Satellite View'}
          >
            <Layers className={`w-4 h-4 ${isSatellite ? 'text-primary' : 'text-muted-foreground'}`} />
          </button>
          {/* My Location */}
          <button
            onClick={() => {
              if (currentLocation) {
                centerOnMe();
              } else {
                navigator.geolocation?.getCurrentPosition(
                  (pos) => setCurrentLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
                  () => toast.error('GPS পারমিশন দিন'),
                  { enableHighAccuracy: true, timeout: 10000 }
                );
              }
            }}
            className="absolute bottom-5 right-5 w-11 h-11 rounded-full bg-background shadow-lg border border-border flex items-center justify-center hover:bg-muted active:scale-95 transition-all z-10"
            title="আমার অবস্থান"
          >
            <Locate className={`w-5 h-5 ${currentLocation ? 'text-primary' : 'text-muted-foreground'}`} />
          </button>
        </motion.div>

        {/* Welcome Card */}
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.3 }}
          className="glass-card p-4 border bg-gradient-to-br from-primary/10 to-accent/10 border-primary/20"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-primary/20">
              <span className="text-xl">🚌</span>
            </div>
            <div className="flex-1">
              <h3 className="text-base font-bold text-foreground mb-0.5">
                স্বাগতম, ড্রাইভার!
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                🚦 ট্রাফিক আইন মেনে চলুন। নিরাপদ ড্রাইভিং নিশ্চিত করুন।
              </p>
            </div>
          </div>
        </motion.div>

        {/* Track button card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="glass-card p-5"
        >
          {currentLocation && (
            <div className="flex items-center gap-2 mb-3 px-3 py-2 bg-muted rounded-xl">
              <Navigation className="w-4 h-4 text-primary" />
              <span className="text-xs text-muted-foreground font-mono">
                {currentLocation.lat.toFixed(5)}, {currentLocation.lng.toFixed(5)}
              </span>
            </div>
          )}

          <Button
            onClick={isTracking ? stopTracking : startTracking}
            className={`w-full h-12 rounded-2xl text-base font-bold ${
              isTracking
                ? 'gradient-danger text-primary-foreground'
                : 'gradient-success text-primary-foreground'
            } hover:opacity-90 transition-opacity`}
          >
            {isTracking ? (
              <><PowerOff className="w-5 h-5 mr-2" /> ট্র্যাকিং বন্ধ করুন</>
            ) : (
              <><Power className="w-5 h-5 mr-2" /> ট্র্যাকিং চালু করুন</>
            )}
          </Button>

          {/* Tracking status message */}
          <motion.div
            key={isTracking ? 'on' : 'off'}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className={`mt-3 p-3 rounded-xl flex items-center gap-3 ${
              isTracking ? 'bg-green-500/10 border border-green-500/20' : 'bg-muted'
            }`}
          >
            {isTracking ? (
              <>
                <motion.div
                  animate={{ scale: [1, 1.3, 1], opacity: [1, 0.5, 1] }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: 'easeInOut' }}
                  className="w-3 h-3 rounded-full bg-green-500 shrink-0"
                />
                <span className="text-sm font-semibold text-green-700 dark:text-green-400">
                  ✅ ট্র্যাকিং চালু — ছাত্র-ছাত্রীরা আপনার লোকেশন দেখতে পাচ্ছে
                </span>
              </>
            ) : (
              <>
                <div className="w-3 h-3 rounded-full bg-muted-foreground/30 shrink-0" />
                <span className="text-sm text-muted-foreground">
                  ট্র্যাকিং বন্ধ আছে — চালু করতে উপরের বাটনে ক্লিক করুন
                </span>
              </>
            )}
          </motion.div>
        </motion.div>

        {/* Seat status */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="glass-card p-5"
        >
          <h3 className="font-bold text-foreground mb-3">সিট প্রাপ্যতা</h3>
          <div className="grid grid-cols-2 gap-3">
            {SEAT_STATUSES.map((status) => (
              <button
                key={status.value}
                onClick={() => updateSeatStatus(status.value)}
                className={`p-3 rounded-2xl text-left transition-all ${
                  seatStatus === status.value
                    ? `${seatColorClass(status.value)} ring-2 ring-offset-2 ring-primary scale-[1.02]`
                    : 'bg-muted hover:bg-muted/80'
                }`}
              >
                <span className="text-lg mb-1 block">{status.icon}</span>
                <span className={`text-sm font-semibold ${seatStatus === status.value ? '' : 'text-foreground'}`}>
                  {status.label}
                </span>
              </button>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Help Chat */}
      <HelpChat />
    </div>
  );
}
