import { useEffect, useState, useRef, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { motion } from 'framer-motion';
import { Bus, Power, PowerOff, LogOut, Wifi, WifiOff, Navigation } from 'lucide-react';
import { SEAT_STATUSES } from '@/lib/types';
import { toast } from 'sonner';
import {
  MAPBOX_TOKEN,
  MAPBOX_STYLE,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  getRoutePath,
} from '@/lib/routeService';

export default function DriverApp() {
  const { user, signOut } = useAuth();
  const [assignment, setAssignment] = useState<any>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [seatStatus, setSeatStatus] = useState('empty');
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const userMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const stopMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const routeSourceIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (user) fetchAssignment();
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [user]);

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
    map.addControl(new mapboxgl.NavigationControl(), 'top-right');
    map.on('load', () => setMapLoaded(true));
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // Draw assigned route + stops on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !assignment?.route_id) return;

    let cancelled = false;

    const drawRoute = async () => {
      // Fetch route + stops
      const [{ data: routeData }, { data: stopsData }] = await Promise.all([
        supabase.from('routes').select('*').eq('id', assignment.route_id).single(),
        supabase.from('route_stops').select('*').eq('route_id', assignment.route_id).order('stop_order'),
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
        // Stop dot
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

        // Label
        const labelEl = document.createElement('div');
        labelEl.innerHTML = `<div style="background:${color};color:white;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.25);font-family:'Plus Jakarta Sans',system-ui;">${idx + 1}. ${stop.name}</div>`;
        const label = new mapboxgl.Marker({ element: labelEl, anchor: 'bottom', offset: [0, -10] })
          .setLngLat([stop.longitude, stop.latitude])
          .addTo(map);
        stopMarkersRef.current.push(label);
      });

      // Fit bounds
      if (stops.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        stops.forEach((s: any) => bounds.extend([s.longitude, s.latitude]));
        if (currentLocation) bounds.extend([currentLocation.lng, currentLocation.lat]);
        map.fitBounds(bounds, { padding: 60, maxZoom: 15 });
      }
    };

    drawRoute();
    return () => { cancelled = true; };
  }, [assignment, mapLoaded]);

  // Update user location marker on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !currentLocation) return;

    if (userMarkerRef.current) {
      userMarkerRef.current.setLngLat([currentLocation.lng, currentLocation.lat]);
      return;
    }

    const el = document.createElement('div');
    el.innerHTML = `
      <div style="position:relative;width:48px;height:48px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:0;border-radius:50%;background:rgba(66,133,244,0.15);animation:user-loc-pulse 2s ease-out infinite;"></div>
        <div style="position:absolute;inset:6px;border-radius:50%;background:rgba(66,133,244,0.08);"></div>
        <div style="width:18px;height:18px;border-radius:50%;background:#4285F4;border:3.5px solid white;box-shadow:0 2px 10px rgba(66,133,244,0.5),0 0 0 1px rgba(66,133,244,0.3);position:relative;z-index:2;"></div>
      </div>
    `;

    const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
      .setLngLat([currentLocation.lng, currentLocation.lat])
      .addTo(map);

    const popup = new mapboxgl.Popup({ offset: 15 }).setHTML(`
      <div style="font-family:'Plus Jakarta Sans',system-ui;padding:4px 0;">
        <strong style="font-size:13px;">📍 আমার অবস্থান</strong><br/>
        <span style="font-size:10px;color:#666;">${currentLocation.lat.toFixed(5)}, ${currentLocation.lng.toFixed(5)}</span>
      </div>
    `);
    marker.setPopup(popup);
    userMarkerRef.current = marker;

    map.flyTo({ center: [currentLocation.lng, currentLocation.lat], zoom: 15 });
  }, [currentLocation, mapLoaded]);

  const fetchAssignment = async () => {
    const { data } = await supabase
      .from('driver_assignments')
      .select('*, buses:bus_id(bus_number, capacity), routes:route_id(name)')
      .eq('driver_id', user!.id)
      .eq('is_active', true)
      .maybeSingle();
    setAssignment(data);
  };

  const sendLocation = useCallback(async (lat: number, lng: number) => {
    if (!assignment) return;

    const { data: existing } = await supabase
      .from('bus_locations')
      .select('id')
      .eq('bus_id', assignment.bus_id)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('bus_locations')
        .update({
          latitude: lat, longitude: lng,
          seat_status: seatStatus, is_tracking: true,
          driver_id: user!.id, speed: 0,
        })
        .eq('id', existing.id);
    } else {
      await supabase
        .from('bus_locations')
        .insert({
          bus_id: assignment.bus_id, driver_id: user!.id,
          latitude: lat, longitude: lng,
          seat_status: seatStatus, is_tracking: true,
        });
    }

    await supabase.from('tracking_logs').insert({
      bus_id: assignment.bus_id, driver_id: user!.id,
      latitude: lat, longitude: lng, seat_status: seatStatus,
    });

    setLastUpdate(new Date());
  }, [assignment, seatStatus, user]);

  const startTracking = async () => {
    if (!navigator.geolocation) {
      toast.error('GPS not supported on this device');
      return;
    }

    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true, timeout: 10000,
        })
      );

      setCurrentLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      await sendLocation(pos.coords.latitude, pos.coords.longitude);
      setIsTracking(true);
      toast.success('Tracking started!');

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => setCurrentLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        (err) => console.error('GPS error:', err),
        { enableHighAccuracy: true }
      );

      intervalRef.current = setInterval(() => {
        navigator.geolocation.getCurrentPosition(
          (pos) => sendLocation(pos.coords.latitude, pos.coords.longitude),
          () => {},
          { enableHighAccuracy: true }
        );
      }, 5000);
    } catch {
      toast.error('GPS permission denied. Please enable location access.');
    }
  };

  const stopTracking = async () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (assignment) {
      await supabase.from('bus_locations').update({ is_tracking: false }).eq('bus_id', assignment.bus_id);
    }
    setIsTracking(false);
  };

  const updateSeatStatus = async (status: string) => {
    setSeatStatus(status);
    if (isTracking && currentLocation) {
      await sendLocation(currentLocation.lat, currentLocation.lng);
    }
    toast.success('Seat status updated');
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
              <h1 className="font-bold text-primary-foreground">UniTrack Driver</h1>
              <p className="text-xs text-primary-foreground/70">
                {assignment?.buses?.bus_number || 'No bus assigned'}
                {assignment?.routes?.name && ` • ${assignment.routes.name}`}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="text-primary-foreground hover:bg-primary-foreground/10 rounded-xl" onClick={signOut}>
            <LogOut className="w-5 h-5" />
          </Button>
        </div>

        {/* Status */}
        <div className="flex items-center gap-3">
          {isTracking ? (
            <Wifi className="w-5 h-5 text-primary-foreground animate-pulse" />
          ) : (
            <WifiOff className="w-5 h-5 text-primary-foreground/50" />
          )}
          <span className="text-primary-foreground/90 text-sm">
            {isTracking ? 'Tracking Active' : 'Not Tracking'}
          </span>
          {lastUpdate && (
            <span className="text-primary-foreground/50 text-xs ml-auto">
              Last: {lastUpdate.toLocaleTimeString()}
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
          {/* Center on me button */}
          {currentLocation && (
            <button
              onClick={centerOnMe}
              className="absolute bottom-5 right-5 w-10 h-10 rounded-full bg-background shadow-lg border border-border flex items-center justify-center hover:bg-muted transition-colors z-10"
              title="আমার অবস্থানে যান"
            >
              <Navigation className="w-4 h-4 text-primary" />
            </button>
          )}
        </motion.div>

        {/* Safety Reminder */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.03 }}
          className="glass-card p-4 border-l-4 border-warning"
        >
          <div className="flex items-start gap-3">
            <motion.div
              animate={{ scale: [1, 1.15, 1] }}
              transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
              className="text-2xl mt-0.5"
            >
              ⚠️
            </motion.div>
            <div>
              <h4 className="font-bold text-foreground text-sm mb-1">🚌 গুরুত্বপূর্ণ নির্দেশনা</h4>
              <p className="text-xs text-muted-foreground leading-relaxed">
                ছাত্র-ছাত্রীদের <span className="font-semibold text-foreground">ওঠানো ও নামানোর সময়</span> অবশ্যই গাড়ি রাস্তার পাশে নিরাপদ স্থানে থামাবেন। রাস্তার মাঝখানে কখনো থামবেন না। যাত্রীদের নিরাপত্তা সর্বপ্রথম!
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
          {!assignment ? (
            <div className="text-center py-8">
              <Bus className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="font-semibold text-foreground">কোনো বাস অ্যাসাইন করা হয়নি</p>
              <p className="text-sm text-muted-foreground">অ্যাডমিনের সাথে যোগাযোগ করুন</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 rounded-2xl gradient-primary flex items-center justify-center">
                  <Bus className="w-6 h-6 text-primary-foreground" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-foreground">{assignment.buses?.bus_number}</h2>
                  <p className="text-sm text-muted-foreground">
                    {assignment.routes?.name || 'রুট নেই'} • {assignment.buses?.capacity} সিট
                  </p>
                </div>
              </div>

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
                      ✅ আপনার ট্র্যাকিং চালু আছে — ছাত্র-ছাত্রীরা আপনার লোকেশন দেখতে পাচ্ছে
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
            </>
          )}
        </motion.div>

        {/* Seat status */}
        {assignment && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="glass-card p-5"
          >
            <h3 className="font-bold text-foreground mb-3">Seat Availability</h3>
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
        )}
      </div>
    </div>
  );
}
