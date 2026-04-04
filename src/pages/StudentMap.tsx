import { useEffect, useState, useRef, useMemo, useCallback } from 'react';

import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from '@/hooks/useLocation';
import { useTheme } from '@/hooks/useTheme';
import { useTickerState } from '@/hooks/useTickerState';
import { useBusAndRouteData } from '@/hooks/useBusAndRouteData';
import { motion, AnimatePresence } from 'framer-motion';
import { Bus, Clock, Users, Navigation, LogOut, Bell, X, Star, MapPin, Gauge, Search, ArrowRight, Locate, Route, ChevronRight, Sun, Moon, Layers, MessageCircle, Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getSeatColor, getSeatLabel, calculateETA, getDistanceKm, type BusLocation } from '@/lib/types';
import HelpChat from '@/components/HelpChat';
import { toast } from 'sonner';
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

// Types are now exported from useBusAndRouteData hook
import type { BusWithDetails } from '@/hooks/useBusAndRouteData';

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

function createBusMarkerEl(seatStatus: string, speed: number | null = null, busNumber?: string): HTMLDivElement {
  const seatColorName = getSeatColor(seatStatus);
  const seatColors: Record<string, string> = { green: '#22c55e', yellow: '#eab308', red: '#ef4444' };
  const seatC = seatColors[seatColorName];
  const { color: speedC, label: speedLabel } = getSpeedColor(speed);
  const displayId = busNumber || 'Bus';

  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'cursor:pointer;z-index:9999;width:80px;height:90px;';
  
  const inner = document.createElement('div');
  inner.style.cssText = 'position:relative;width:80px;height:90px;';
  
  // Bus number badge on top
  const badge = document.createElement('div');
  badge.style.cssText = `position:absolute;top:22px;left:50%;transform:translateX(-50%);background:${seatC};color:white;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.3);line-height:15px;letter-spacing:0.3px;z-index:2;font-family:'Plus Jakarta Sans',system-ui,sans-serif;`;
  badge.textContent = displayId;
  
  // Glowing location pin on top of bus
  const pinEl = document.createElement('div');
  pinEl.innerHTML = `<svg width="20" height="24" viewBox="0 0 20 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 0 6px rgba(0,210,255,0.8)) drop-shadow(0 0 12px rgba(0,210,255,0.4));"><path d="M10 0C4.48 0 0 4.48 0 10c0 7.5 10 14 10 14s10-6.5 10-14c0-5.52-4.48-10-10-10zm0 13.5c-1.93 0-3.5-1.57-3.5-3.5S8.07 6.5 10 6.5s3.5 1.57 3.5 3.5-1.57 3.5-3.5 3.5z" fill="#00D4FF"/><circle cx="10" cy="10" r="3" fill="white"/></svg>`;
  pinEl.style.cssText = 'position:absolute;top:0;left:50%;transform:translateX(-50%);z-index:3;';

  // University bus image (no background)
  const busImg = document.createElement('img');
  busImg.src = '/university-bus.png';
  busImg.style.cssText = `position:absolute;top:38px;left:50%;transform:translateX(-50%);width:70px;height:auto;z-index:1;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.4));`;
  
  // Speed badge at bottom
  const speedBadge = document.createElement('div');
  speedBadge.style.cssText = `position:absolute;bottom:0;left:50%;transform:translateX(-50%);background:${speedC};color:white;padding:1px 6px;border-radius:8px;font-size:8px;font-weight:700;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.2);line-height:13px;z-index:2;font-family:'Plus Jakarta Sans',system-ui,sans-serif;`;
  speedBadge.textContent = speed != null && speed > 0 ? Math.round(speed) + ' km/h' : speedLabel;
  
  inner.appendChild(pinEl);
  inner.appendChild(badge);
  inner.appendChild(busImg);
  inner.appendChild(speedBadge);
  wrapper.appendChild(inner);
  
  return wrapper;
}

function createStopMarkerEl(color: string, isSelected: boolean = false): HTMLDivElement {
  const size = isSelected ? 18 : 14;
  const border = isSelected ? 3 : 2;
  const el = document.createElement('div');
  el.innerHTML = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color || '#6366f1'};border:${border}px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);transition:all 0.2s;"></div>`;
  return el;
}

export default function StudentMap() {
  const { user, loading, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { userLocation, locationGranted, locationLoading, locationError, requestLocation } = useLocation();

  // ── Data hooks (isolated) ──────────────────────────────────
  const {
    buses, routesWithStops, announcements,
    selectedBus, setSelectedBus, busesLoadedOnce,
  } = useBusAndRouteData();

  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem('readAnnouncementIds');
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch { return new Set(); }
  });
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
  const [showBestBusPill, setShowBestBusPill] = useState(true);
  const [globeSpinComplete, setGlobeSpinComplete] = useState(false);

  // Welcome flow states
  const [welcomeStep, setWelcomeStep] = useState<'idle' | 'locating' | 'show-buses' | 'prompt-route' | 'done'>('idle');
  const [introDone, setIntroDone] = useState(false);
  const [routePromptDismissed, setRoutePromptDismissed] = useState(false);
  const [nearbyBuses, setNearbyBuses] = useState<Array<BusWithDetails & { distance: number; routeName: string }>>([]);
  const welcomeTriggeredRef = useRef(false);
  const introRunningRef = useRef(false);
  const userLocationRef = useRef(userLocation);
  const routesRef = useRef(routesWithStops);
  const busesRef = useRef(buses);
  const requestLocationRef = useRef(requestLocation);
  const rotationFrameRef = useRef<number | null>(null);
  const welcomeSequenceCompleteRef = useRef(false);
  const initialStyleLoadHandledRef = useRef(false);
  const styleReloadTimerRef = useRef<number | null>(null);

  const mapRef = useRef<mapboxgl.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const busMarkersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const stopMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const routeSourceIdsRef = useRef<string[]>([]);
  const highlightSourceIdRef = useRef<string | null>(null);
  const searchMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const routeInfoMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const hasFitBoundsRef = useRef(false);
  const selectedBusRef = useRef<BusWithDetails | null>(null);
  const userMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const locateOnReadyRef = useRef(false);
  const locateCenteredRef = useRef(false);
  const [navigationActive, setNavigationActive] = useState(false);
  const [isSatellite, setIsSatellite] = useState(false);
  const [locatePulsing, setLocatePulsing] = useState(false);
  const [showDeniedModal, setShowDeniedModal] = useState(false);
  const [compassActive, setCompassActive] = useState(false);
  const [compassPaused, setCompassPaused] = useState(false);
  const compassHeadingRef = useRef<number>(0);
  const compassAnimRef = useRef<number | null>(null);
  const userInteractingRef = useRef(false);
  const coneDivRef = useRef<HTMLDivElement | null>(null);
  const [helpChatOpen, setHelpChatOpen] = useState(false);
  const shouldForceAllRoutesView = useMemo(
    () => !introDone || (welcomeStep === 'prompt-route' && !routePromptDismissed && !selectedBus),
    [introDone, welcomeStep, routePromptDismissed, !!selectedBus]
  );

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    let spinTimeoutId: number | null = null;

    mapboxgl.accessToken = MAPBOX_TOKEN;
    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: MAPBOX_STYLE,
      center: [90.4125, 23.8103],
      zoom: 0.2, // Ultra zoom out - tiny Earth in deep space
      projection: 'globe' as any,
    });

    // Add atmosphere/fog for space effect on globe view
    map.on('load', () => {
      map.setFog({
        color: 'rgb(40, 100, 255)',
        'high-color': 'rgb(100, 140, 255)',
        'horizon-blend': 0.2,
        'space-color': 'rgb(2, 1, 8)',
        'star-intensity': 1.0,
      } as any);

      // Slow globe rotation animation before zoom-in
      let bearing = 0;
      const spinSpeed = 0.15; // degrees per frame

      const spinGlobe = () => {
        if (map.getZoom() < 3) {
          bearing -= spinSpeed;
          map.rotateTo(bearing % 360, { duration: 0 });
          rotationFrameRef.current = requestAnimationFrame(spinGlobe);
        } else {
          rotationFrameRef.current = null;
        }
      };
      rotationFrameRef.current = requestAnimationFrame(spinGlobe);

      // Always keep the same intro timing before the guided welcome sequence starts
      spinTimeoutId = window.setTimeout(() => {
        if (rotationFrameRef.current) {
          cancelAnimationFrame(rotationFrameRef.current);
          rotationFrameRef.current = null;
        }
        setGlobeSpinComplete(true);
      }, 3000);

      setMapLoaded(true);
    });

    map.on('style.load', () => {
      routeSourceIdsRef.current = [];
      highlightSourceIdRef.current = null;

      if (userMarkerRef.current) {
        userMarkerRef.current.remove();
        userMarkerRef.current = null;
      }

      busMarkersRef.current.forEach(m => m.remove());
      busMarkersRef.current.clear();
      busFitDoneRef.current = false;

      if (!initialStyleLoadHandledRef.current) {
        initialStyleLoadHandledRef.current = true;
        return;
      }

      if (styleReloadTimerRef.current !== null) {
        window.clearTimeout(styleReloadTimerRef.current);
      }

      setMapLoaded(false);
      styleReloadTimerRef.current = window.setTimeout(() => {
        setMapLoaded(true);
        styleReloadTimerRef.current = null;
      }, 100);
    });

    mapRef.current = map;

    return () => {
      if (spinTimeoutId !== null) {
        window.clearTimeout(spinTimeoutId);
      }
      if (styleReloadTimerRef.current !== null) {
        window.clearTimeout(styleReloadTimerRef.current);
      }
      if (rotationFrameRef.current) {
        cancelAnimationFrame(rotationFrameRef.current);
        rotationFrameRef.current = null;
      }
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
        <div class="compass-cone" style="position:absolute;width:80px;height:80px;pointer-events:none;opacity:0;transition:opacity 0.3s;">
          <div style="position:absolute;top:0;left:50%;transform:translateX(-50%);width:0;height:0;border-left:18px solid transparent;border-right:18px solid transparent;border-bottom:32px solid rgba(185,28,28,0.25);filter:blur(2px);"></div>
        </div>
        <div style="position:absolute;inset:-10px;border-radius:50%;background:rgba(185,28,28,0.18);animation:user-loc-wave 2.5s ease-out infinite;"></div>
        <div style="position:absolute;inset:0;border-radius:50%;background:rgba(185,28,28,0.15);animation:user-loc-wave 2.5s ease-out 0.7s infinite;"></div>
        <div style="position:absolute;inset:12px;border-radius:50%;background:rgba(185,28,28,0.12);animation:user-loc-wave 2.5s ease-out 1.4s infinite;"></div>
        <div style="position:absolute;inset:22px;border-radius:50%;background:rgba(153,27,27,0.14);animation:user-loc-glow 2s ease-in-out infinite;"></div>
        <div style="width:20px;height:20px;border-radius:50%;background:linear-gradient(135deg,#b91c1c,#7f1d1d);border:3.5px solid white;box-shadow:0 0 16px rgba(185,28,28,0.7),0 0 32px rgba(153,27,27,0.4),0 2px 6px rgba(0,0,0,0.2);position:relative;z-index:2;"></div>
      </div>
    `;

    coneDivRef.current = el.querySelector('.compass-cone') as HTMLDivElement;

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

  // ─── Compass orientation: device heading → map bearing + cone ───
  useEffect(() => {
    if (!compassActive || compassPaused) {
      // Hide cone when compass is off
      if (coneDivRef.current) coneDivRef.current.style.opacity = '0';
      if (compassAnimRef.current) cancelAnimationFrame(compassAnimRef.current);
      compassAnimRef.current = null;
      return;
    }

    // Show cone
    if (coneDivRef.current) coneDivRef.current.style.opacity = '1';

    let currentBearing = compassHeadingRef.current;
    let targetBearing = currentBearing;

    const lerp = (a: number, b: number, t: number) => {
      // Handle wrapping around 360
      let diff = b - a;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      return a + diff * t;
    };

    const animate = () => {
      currentBearing = lerp(currentBearing, targetBearing, 0.1);
      const map = mapRef.current;
      if (map && !userInteractingRef.current) {
        map.setBearing(-currentBearing);
        // Keep centered on user
        const loc = userLocationRef.current;
        if (loc) {
          map.setCenter([loc.lng, loc.lat]);
        }
      }
      // Rotate the cone to match heading relative to map bearing
      if (coneDivRef.current) {
        coneDivRef.current.style.transform = `rotate(${currentBearing}deg)`;
      }
      compassAnimRef.current = requestAnimationFrame(animate);
    };

    const handleOrientation = (e: DeviceOrientationEvent) => {
      // Use webkitCompassHeading for iOS, alpha for Android
      const heading = (e as any).webkitCompassHeading ?? (e.alpha != null ? 360 - e.alpha : null);
      if (heading != null) {
        targetBearing = heading;
        compassHeadingRef.current = heading;
      }
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    compassAnimRef.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      if (compassAnimRef.current) cancelAnimationFrame(compassAnimRef.current);
      compassAnimRef.current = null;
    };
  }, [compassActive, compassPaused]);

  // ─── Detect manual map interaction → pause compass ───
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !compassActive) return;

    const onInteractionStart = () => {
      userInteractingRef.current = true;
      if (compassActive && !compassPaused) {
        setCompassPaused(true);
      }
    };
    const onInteractionEnd = () => {
      userInteractingRef.current = false;
    };

    map.on('dragstart', onInteractionStart);
    map.on('rotatestart', onInteractionStart);
    map.on('dragend', onInteractionEnd);
    map.on('rotateend', onInteractionEnd);

    return () => {
      map.off('dragstart', onInteractionStart);
      map.off('rotatestart', onInteractionStart);
      map.off('dragend', onInteractionEnd);
      map.off('rotateend', onInteractionEnd);
    };
  }, [compassActive, compassPaused]);

  // ─── Request iOS DeviceOrientation permission ───
  const requestCompassPermission = useCallback(async () => {
    const DOE = DeviceOrientationEvent as any;
    if (typeof DOE.requestPermission === 'function') {
      try {
        const result = await DOE.requestPermission();
        return result === 'granted';
      } catch {
        return false;
      }
    }
    // Android / desktop — no permission needed
    return true;
  }, []);

  const activateCompass = useCallback(async () => {
    const granted = await requestCompassPermission();
    if (!granted) {
      toast.error('Compass permission প্রয়োজন। Settings থেকে Motion & Orientation access দিন।');
      return;
    }
    setCompassActive(true);
    setCompassPaused(false);
  }, [requestCompassPermission]);

  const resetCompass = useCallback(() => {
    setCompassPaused(false);
    const map = mapRef.current;
    const loc = userLocationRef.current;
    if (map && loc) {
      map.flyTo({
        center: [loc.lng, loc.lat],
        zoom: 15,
        pitch: 45,
        duration: 1000,
        essential: true,
      });
    }
  }, []);


  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);

  useEffect(() => {
    routesRef.current = routesWithStops;
  }, [routesWithStops]);

  useEffect(() => {
    busesRef.current = buses;
  }, [buses]);

  useEffect(() => {
    requestLocationRef.current = requestLocation;
  }, [requestLocation]);

  useEffect(() => {
    if (!userLocation || !locateOnReadyRef.current) return;

    locateOnReadyRef.current = false;
    mapRef.current?.flyTo({
      center: [userLocation.lng, userLocation.lat],
      zoom: 16,
      duration: 800,
      essential: true,
    });
  }, [userLocation]);

  // Data fetching is now handled by useBusAndRouteData hook

  // Welcome flow: trigger when map + routes are ready
  useEffect(() => {
    if (welcomeTriggeredRef.current || introRunningRef.current) return;
    if (!mapLoaded || !mapRef.current) return;
    if (!globeSpinComplete) return;
    if (routesWithStops.length === 0) return;

    welcomeTriggeredRef.current = true;
    introRunningRef.current = true;
    setWelcomeStep('locating');
    setSelectedBus(null);
    setSelectedRoute(null);
    setRoutePromptDismissed(false);

    if (locationGranted && !userLocationRef.current) {
      requestLocationRef.current();
    }

    if (rotationFrameRef.current) {
      cancelAnimationFrame(rotationFrameRef.current);
      rotationFrameRef.current = null;
    }

    const map = mapRef.current;
    const routesSnapshot = routesRef.current;
    let dead = false;
    const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    const waitForUserLocation = async (timeoutMs: number) => {
      const startedAt = Date.now();
      while (!dead && Date.now() - startedAt < timeoutMs) {
        if (userLocationRef.current) return userLocationRef.current;
        await delay(200);
      }
      return userLocationRef.current;
    };

    (async () => {
      map.flyTo({
        center: [90.4125, 23.8103],
        zoom: 7,
        bearing: 0,
        pitch: 0,
        duration: 2800,
        essential: true,
        curve: 1.5,
      });
      await delay(3000);
      if (dead) return;

      const allStops = routesSnapshot.flatMap(r => r.stops);
      if (allStops.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        allStops.forEach(s => bounds.extend([s.longitude, s.latitude]));
        map.fitBounds(bounds, {
          padding: { top: 120, bottom: 200, left: 50, right: 50 },
          maxZoom: 14,
          duration: 2500,
        });
        await delay(3000);
        if (dead) return;
      }

      map.flyTo({
        center: [90.4125, 23.8103],
        zoom: 9,
        bearing: 0,
        pitch: 0,
        duration: 1800,
        essential: true,
        curve: 1.2,
      });
      await delay(2200);
      if (dead) return;

      const loc = userLocationRef.current ?? await waitForUserLocation(12000);
      if (dead) return;

      if (loc) {
        map.flyTo({
          center: [loc.lng, loc.lat],
          zoom: 15,
          duration: 3000,
          essential: true,
          curve: 1.5,
        });
        await delay(3200);
        if (dead) return;
      }

      welcomeSequenceCompleteRef.current = true;
      busFitDoneRef.current = true;
      setIntroDone(true);
      setWelcomeStep('prompt-route');
      introRunningRef.current = false;
    })();

    return () => {
      dead = true;
      introRunningRef.current = false;
    };
  }, [mapLoaded, globeSpinComplete, routesWithStops.length, locationGranted]);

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

  // Update bus markers — filter by selected route
  const busFitDoneRef = useRef(false);
  // Hide/show all map elements when navigation mode toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    if (navigationActive) {
      // Hide all stop markers
      stopMarkersRef.current.forEach(m => m.remove());
      // Hide all bus markers
      busMarkersRef.current.forEach(m => m.remove());
      // Hide all route layers
      routeSourceIdsRef.current.forEach(id => {
        if (map.getLayer(id + '-border')) map.setLayoutProperty(id + '-border', 'visibility', 'none');
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      });
    } else {
      // Restore route layers visibility
      routeSourceIdsRef.current.forEach(id => {
        if (map.getLayer(id + '-border')) map.setLayoutProperty(id + '-border', 'visibility', 'visible');
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
      });
      // Re-add stop markers
      stopMarkersRef.current.forEach(m => m.addTo(map));
      // Re-add bus markers
      busMarkersRef.current.forEach(m => m.addTo(map));
    }
  }, [navigationActive, mapLoaded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (navigationActive) return; // Don't update bus markers while navigation is active

    // Filter buses: if a route is selected, only show buses on that route
    const activeRouteId = shouldForceAllRoutesView ? null : selectedRoute;
    const visibleBuses = activeRouteId
      ? buses.filter(b => (b as any).route_id === activeRouteId)
      : buses;

    const currentIds = new Set(visibleBuses.map(b => b.id));

    busMarkersRef.current.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.remove();
        busMarkersRef.current.delete(id);
      }
    });

    visibleBuses.forEach((bus) => {
      const existing = busMarkersRef.current.get(bus.id);
      if (existing) {
        // Smooth animate marker to new position
        const oldLngLat = existing.getLngLat();
        const startLng = oldLngLat.lng;
        const startLat = oldLngLat.lat;
        const endLng = bus.longitude;
        const endLat = bus.latitude;
        const dist = Math.abs(endLng - startLng) + Math.abs(endLat - startLat);
        if (dist > 0.000001) {
          const duration = 2000; // 2s smooth transition
          const startTime = performance.now();
          const animate = (now: number) => {
            const elapsed = now - startTime;
            const t = Math.min(elapsed / duration, 1);
            // ease-in-out cubic
            const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            const lng = startLng + (endLng - startLng) * ease;
            const lat = startLat + (endLat - startLat) * ease;
            existing.setLngLat([lng, lat]);
            if (t < 1) requestAnimationFrame(animate);
          };
          requestAnimationFrame(animate);
        }
        // Update visual content
        const oldEl = existing.getElement();
        const newEl = createBusMarkerEl(bus.seat_status, bus.speed, bus.bus_number);
        while (oldEl.firstChild) oldEl.removeChild(oldEl.firstChild);
        while (newEl.firstChild) oldEl.appendChild(newEl.firstChild);
      } else {
        const el = createBusMarkerEl(bus.seat_status, bus.speed, bus.bus_number);
        const busId = bus.id;
        el.addEventListener('click', () => {
          const latest = busesDataRef.current.find(b => b.id === busId) || bus;
          setSelectedBus(latest);
          map.flyTo({ center: [latest.longitude, latest.latitude], zoom: 15, duration: 800 });
        });
        const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([bus.longitude, bus.latitude])
          .addTo(map);
        busMarkersRef.current.set(bus.id, marker);
      }
    });

  }, [buses, selectedRoute, mapLoaded, shouldForceAllRoutesView, navigationActive]);

  // Keep a ref of latest buses data for click handlers
  const busesDataRef = useRef<BusWithDetails[]>([]);
  useEffect(() => {
    busesDataRef.current = buses;
  }, [buses]);

  // Keep selectedBusRef in sync
  useEffect(() => {
    selectedBusRef.current = selectedBus;
  }, [selectedBus]);

  // When a bus is selected, highlight its driver-assigned route + fit bounds
  useEffect(() => {
    if (!selectedBus || !mapLoaded) return;
    const map = mapRef.current;
    if (!map) return;

    if (selectedBus.route_id) {
      setSelectedRoute(selectedBus.route_id);

      const route = routesWithStops.find(r => r.id === selectedBus.route_id);
      if (route && route.stops.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        route.stops.forEach(s => bounds.extend([s.longitude, s.latitude]));
        bounds.extend([selectedBus.longitude, selectedBus.latitude]);
        const isMobile = window.innerWidth < 640;
        const pad = isMobile
          ? { top: 60, bottom: 240, left: 30, right: 30 }
          : { top: 80, bottom: 360, left: 60, right: 60 };
        setTimeout(() => {
          map.fitBounds(bounds, {
            padding: pad,
            maxZoom: 15,
            duration: 1200,
            essential: true,
          });
        }, 100);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBus?.id, mapLoaded]);

  // Fetch functions removed — now handled by useBusAndRouteData hook

  // Track previous selectedRoute to only fitBounds on change
  const prevSelectedRouteRef = useRef<string | null>(null);

  // Draw route polylines and stop markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.isStyleLoaded() || routesWithStops.length === 0) return;

    let cancelled = false;
    const activeRouteId = shouldForceAllRoutesView ? null : selectedRoute;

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

    const routesToShow = activeRouteId
      ? routesWithStops.filter(r => r.id === activeRouteId)
      : routesWithStops;

    const routeSelectionChanged = prevSelectedRouteRef.current !== activeRouteId;
    prevSelectedRouteRef.current = activeRouteId;

    // Fly to route bounds when selection changes (only after intro is done)
    if (routeSelectionChanged && !selectedBusRef.current && introDone) {
      const allRouteStops = routesToShow.flatMap(r => r.stops);
      if (allRouteStops.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        allRouteStops.forEach(s => bounds.extend([s.longitude, s.latitude]));
        // Responsive padding — smaller on mobile
        const isMobile = window.innerWidth < 640;
        const pad = isMobile
          ? { top: 80, bottom: 140, left: 30, right: 30 }
          : { top: 120, bottom: 200, left: 50, right: 50 };
        map.fitBounds(bounds, { padding: pad, maxZoom: 15, duration: 1400, essential: true });
        hasFitBoundsRef.current = true;
      }
    }

    const drawRoutes = async () => {
      const resolvedRoutes = await Promise.all(
        routesToShow.map(async (route) => ({
          route,
          result: route.stops.length > 1 || route.route_geometry
            ? await getRoutePath(route.route_geometry, route.stops)
            : null,
        }))
      );

      if (cancelled || !map.isStyleLoaded()) return;

      for (const { route, result } of resolvedRoutes) {
        const color = route.color || '#6366f1';
        const isSelected = activeRouteId === route.id;
        const sourceId = `route-${route.id}`;

        if (result && !map.getSource(sourceId)) {
          const { path } = result;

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

        if (cancelled) return;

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

    };

    drawRoutes();

    return () => {
      cancelled = true;
    };
  }, [routesWithStops, selectedRoute, mapLoaded, introDone, shouldForceAllRoutesView]);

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

  // ── Ticker (isolated hook) ─────────────────────────────────
  const { items: unifiedTickerItems, index: unifiedTickerIndex, cycle: tickerCycle } = useTickerState(buses, userLocation);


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
        // Search Mapbox, Nominatim (OSM), and Photon in parallel for maximum coverage
        const bbox = '88.0,20.0,93.0,27.0';
        const proximity = userLocation ? `&proximity=${userLocation.lng},${userLocation.lat}` : '&proximity=90.4125,23.8103';
        const mapboxUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(searchQuery)}.json?access_token=${MAPBOX_TOKEN}&country=bd&bbox=${bbox}&limit=5&language=en,bn&types=poi,address,place,locality,neighborhood,district${proximity}`;
        const nominatimEnUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(searchQuery)}&format=json&countrycodes=bd&limit=8&viewbox=88.0,27.0,93.0,20.0&accept-language=en&addressdetails=1`;
        const nominatimBnUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(searchQuery)}&format=json&countrycodes=bd&limit=8&viewbox=88.0,27.0,93.0,20.0&accept-language=bn&addressdetails=1`;
        const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(searchQuery)}&bbox=88.0,20.0,93.0,27.0&limit=5&lang=en&lat=${userLocation?.lat ?? 23.8103}&lon=${userLocation?.lng ?? 90.4125}`;
        const locationIqEnUrl = `https://us1.locationiq.com/v1/search?key=pk.0f67c6fc0e06923afe87041b21343043&q=${encodeURIComponent(searchQuery)}&format=json&countrycodes=bd&limit=8&accept-language=en&viewbox=88.0,27.0,93.0,20.0&bounded=0&addressdetails=1`;
        const locationIqBnUrl = `https://us1.locationiq.com/v1/search?key=pk.0f67c6fc0e06923afe87041b21343043&q=${encodeURIComponent(searchQuery)}&format=json&countrycodes=bd&limit=8&accept-language=bn&viewbox=88.0,27.0,93.0,20.0&bounded=0&addressdetails=1`;

        const [mapboxRes, nominatimEnRes, nominatimBnRes, photonRes, locationIqEnRes, locationIqBnRes] = await Promise.allSettled([
          fetch(mapboxUrl),
          fetch(nominatimEnUrl),
          fetch(nominatimBnUrl),
          fetch(photonUrl),
          fetch(locationIqEnUrl),
          fetch(locationIqBnUrl),
        ]);

        const results: Array<{ name: string; latitude: number; longitude: number; place_name: string }> = [];
        const seen = new Map<string, number>();

        const addResult = (name: string, place_name: string, latitude: number, longitude: number, isBn = false) => {
          const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
          if (seen.has(key)) {
            if (isBn) {
              const idx = seen.get(key)!;
              const existing = results[idx];
              if (existing.name && name && existing.name !== name && !existing.name.includes(name)) {
                existing.name = `${existing.name} / ${name}`;
              }
            }
            return;
          }
          seen.set(key, results.length);
          results.push({ name, place_name, latitude, longitude });
        };

        // Parse Mapbox results
        if (mapboxRes.status === 'fulfilled' && mapboxRes.value.ok) {
          const data = await mapboxRes.value.json();
          for (const f of (data.features || [])) {
            addResult(f.text || f.place_name, f.place_name, f.center[1], f.center[0]);
          }
        }

        // Parse Nominatim EN results
        if (nominatimEnRes.status === 'fulfilled' && nominatimEnRes.value.ok) {
          const data = await nominatimEnRes.value.json();
          for (const item of data) {
            addResult(item.display_name.split(',')[0], item.display_name, parseFloat(item.lat), parseFloat(item.lon));
          }
        }

        // Parse Nominatim BN results — merge Bengali names
        if (nominatimBnRes.status === 'fulfilled' && nominatimBnRes.value.ok) {
          const data = await nominatimBnRes.value.json();
          for (const item of data) {
            addResult(item.display_name.split(',')[0], item.display_name, parseFloat(item.lat), parseFloat(item.lon), true);
          }
        }

        // Parse Photon results
        if (photonRes.status === 'fulfilled' && photonRes.value.ok) {
          const data = await photonRes.value.json();
          for (const f of (data.features || [])) {
            const coords = f.geometry?.coordinates;
            if (!coords) continue;
            const props = f.properties || {};
            const name = props.name || props.street || props.city || '';
            const parts = [name, props.city, props.district, props.state].filter(Boolean);
            addResult(name, parts.join(', '), coords[1], coords[0]);
          }
        }

        // Parse LocationIQ EN results
        if (locationIqEnRes.status === 'fulfilled' && locationIqEnRes.value.ok) {
          const data = await locationIqEnRes.value.json();
          for (const item of (Array.isArray(data) ? data : [])) {
            addResult(item.display_name?.split(',')[0] || '', item.display_name || '', parseFloat(item.lat), parseFloat(item.lon));
          }
        }

        // Parse LocationIQ BN results — merge Bengali names
        if (locationIqBnRes.status === 'fulfilled' && locationIqBnRes.value.ok) {
          const data = await locationIqBnRes.value.json();
          for (const item of (Array.isArray(data) ? data : [])) {
            addResult(item.display_name?.split(',')[0] || '', item.display_name || '', parseFloat(item.lat), parseFloat(item.lon), true);
          }
        }

        setGeocodeResults(results.slice(0, 12));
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

    // Remove previous route info marker
    if (routeInfoMarkerRef.current) {
      routeInfoMarkerRef.current.remove();
      routeInfoMarkerRef.current = null;
    }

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

      // Add distance/time info marker at route midpoint (Google Maps style)
      if (coordinates.length >= 2) {
        const midIdx = Math.floor(coordinates.length / 2);
        const midCoord = coordinates[midIdx];
        const distKm = matchingRouteSegment.totalDistance || 0;
        const timeMin = Math.round((distKm / 25) * 60);

        const infoEl = document.createElement('div');
        infoEl.innerHTML = `<div style="background:white;color:#1a1a1a;padding:5px 12px;border-radius:20px;font-size:12px;font-weight:700;white-space:nowrap;box-shadow:0 2px 12px rgba(0,0,0,0.2);font-family:'Plus Jakarta Sans',system-ui;display:flex;align-items:center;gap:6px;border:1.5px solid ${matchingRouteSegment.routeColor}20;">
          <span style="color:${matchingRouteSegment.routeColor};">${timeMin} min</span>
          <span style="color:#999;">•</span>
          <span style="color:#666;">${distKm.toFixed(1)} km</span>
        </div>`;
        const infoMarker = new mapboxgl.Marker({ element: infoEl, anchor: 'center' })
          .setLngLat(midCoord as [number, number])
          .addTo(map);
        routeInfoMarkerRef.current = infoMarker;
      }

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

  const pulseUserMarker = () => {
    const markerEl = userMarkerRef.current?.getElement();
    if (!markerEl) return;
    markerEl.style.transition = 'transform 0.3s cubic-bezier(0.34,1.56,0.64,1)';
    markerEl.style.transform = 'scale(1.5)';
    setTimeout(() => {
      markerEl.style.transform = 'scale(0.85)';
      setTimeout(() => {
        markerEl.style.transform = 'scale(1.15)';
        setTimeout(() => {
          markerEl.style.transform = 'scale(1)';
          setTimeout(() => { markerEl.style.transition = ''; }, 300);
        }, 200);
      }, 200);
    }, 300);
  };

  const cinematicFlyTo = (lng: number, lat: number) => {
    const map = mapRef.current;
    if (!map) return;

    if (locateCenteredRef.current) {
      // Second click: reset to north-up flat view + deactivate compass
      locateCenteredRef.current = false;
      setCompassActive(false);
      setCompassPaused(false);
      map.flyTo({
        center: [lng, lat],
        zoom: 15,
        bearing: 0,
        pitch: 0,
        duration: 1500,
        essential: true,
        curve: 1.2,
      });
      map.once('moveend', pulseUserMarker);
      return;
    }

    // First click: cinematic tilt + activate compass
    locateCenteredRef.current = true;
    map.flyTo({
      center: [lng, lat],
      zoom: 15,
      bearing: 25,
      pitch: 45,
      duration: 2000,
      essential: true,
      curve: 1.42,
    });
    map.once('moveend', () => {
      pulseUserMarker();
      activateCompass();
    });
  };

  const handleLocateClick = () => {
    if (userLocation) {
      cinematicFlyTo(userLocation.lng, userLocation.lat);
      return;
    }

    setLocatePulsing(true);

    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' as PermissionName }).then((perm) => {
        if (perm.state === 'denied') {
          setLocatePulsing(false);
          setShowDeniedModal(true);
          return;
        }
        callNativeGeolocation();
      }).catch(() => callNativeGeolocation());
    } else {
      callNativeGeolocation();
    }
  };

  const callNativeGeolocation = () => {
    if (!navigator.geolocation) {
      setLocatePulsing(false);
      toast.error('আপনার ব্রাউজার GPS সাপোর্ট করে না');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocatePulsing(false);
        const { latitude, longitude } = position.coords;
        requestLocation();
        cinematicFlyTo(longitude, latitude);
      },
      (err) => {
        setLocatePulsing(false);
        if (err.code === 1) {
          setShowDeniedModal(true);
        } else if (err.code === 2) {
          toast.error('ফোনের Location/GPS চালু করে আবার চাপুন');
        } else {
          toast.error('লোকেশন পাওয়া যায়নি, আবার চেষ্টা করুন');
        }
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 },
    );
  };

  const locationStatusMessage = !userLocation
    ? locationError === 'denied'
      ? 'ব্রাউজার সেটিংস থেকে location permission চালু করুন'
      : locationError === 'unavailable'
        ? 'ফোনের Location/GPS চালু করে আবার চাপুন'
        : locationError === 'timeout'
          ? 'লোকেশন পাওয়া যায়নি, আবার চাপুন'
          : null
    : null;

  // Reset pill visibility when best bus changes
  useEffect(() => {
    if (bestBus) setShowBestBusPill(true);
  }, [bestBus?.id]);

  return (
    <div className="h-screen h-[100dvh] w-screen relative overflow-hidden">
      {/* Space nebula background - visible when zoomed out on globe */}
      <div className="absolute inset-0 z-[-1] pointer-events-none globe-space-bg" />
      {/* Map - contained in its own stacking context */}
      <div ref={mapContainerRef} className="absolute inset-0 z-0" />
      {/* Atmospheric glow overlay */}
      <div className="absolute inset-0 z-[1] pointer-events-none globe-atmosphere-overlay" />

      {/* Satellite toggle button */}
      <button
        onClick={() => {
          const map = mapRef.current;
          if (!map) return;
          const newSat = !isSatellite;
          setIsSatellite(newSat);
          map.setStyle(newSat ? 'mapbox://styles/mapbox/satellite-streets-v12' : MAPBOX_STYLE);
        }}
        className="absolute bottom-44 right-4 z-[900] w-11 h-11 rounded-full bg-background shadow-lg border border-border flex items-center justify-center hover:bg-muted active:scale-95 transition-all"
        title={isSatellite ? 'Map View' : 'Satellite View'}
      >
        <Layers className={`w-5 h-5 ${isSatellite ? 'text-primary' : 'text-muted-foreground'}`} />
      </button>

      {/* Compass Reset button — shown when compass is paused by user gesture */}
      <AnimatePresence>
        {compassActive && compassPaused && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            onClick={resetCompass}
            className="absolute bottom-[11.5rem] right-4 z-[900] w-11 h-11 rounded-full bg-background shadow-lg border border-border flex items-center justify-center hover:bg-muted active:scale-95 transition-all"
            title="কম্পাস রিসেট করুন"
          >
            <Compass className="w-5 h-5 text-primary" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* My Location button (Google Maps style) */}
      <button
        onClick={handleLocateClick}
        className={`absolute bottom-32 right-4 z-[900] w-11 h-11 rounded-full shadow-lg border flex items-center justify-center active:scale-95 transition-all ${
          compassActive && !compassPaused
            ? 'bg-primary border-primary/20 ring-2 ring-primary/30'
            : userLocation || locationGranted
              ? 'bg-background border-border hover:bg-muted'
              : 'bg-primary border-primary/20 hover:opacity-90'
        }`}
        title={compassActive ? 'কম্পাস মোড চালু' : locatePulsing ? 'লোকেশন খোঁজা হচ্ছে...' : locationLoading ? 'লোকেশন খোঁজা হচ্ছে' : userLocation ? 'আমার অবস্থান' : 'লোকেশন চালু করুন'}
        aria-label={compassActive ? 'কম্পাস মোড চালু' : locatePulsing ? 'লোকেশন খোঁজা হচ্ছে...' : userLocation ? 'আমার অবস্থান' : 'লোকেশন চালু করুন'}
      >
        {compassActive && !compassPaused ? (
          <Navigation className="w-5 h-5 text-primary-foreground" />
        ) : (
          <Locate className={`w-5 h-5 ${userLocation || locationGranted ? 'text-primary' : 'text-primary-foreground'} ${locatePulsing || locationLoading ? 'animate-pulse' : ''}`} />
        )}
        {(locatePulsing || (locationLoading && !userLocation)) && (
          <>
            <span className="absolute inset-0 rounded-full border-2 border-primary animate-ping opacity-40" />
            <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full border border-background bg-accent animate-pulse" />
          </>
        )}
      </button>
      {locationStatusMessage && !showDeniedModal && (
        <div className="absolute bottom-32 right-20 z-[900] max-w-[220px] rounded-2xl border border-border bg-background/95 px-3 py-2 text-xs font-medium text-foreground shadow-lg backdrop-blur-sm">
          {locationStatusMessage}
        </div>
      )}

      {/* Location Permission Denied Modal */}
      <AnimatePresence>
        {showDeniedModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            onClick={() => setShowDeniedModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-background rounded-2xl border border-border shadow-2xl max-w-sm w-full p-6 space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                  <MapPin className="w-5 h-5 text-destructive" />
                </div>
                <h3 className="text-lg font-semibold text-foreground">Location Permission বন্ধ আছে</h3>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                আপনার ব্রাউজার Location access block করে রেখেছে। চালু করতে নিচের ধাপগুলো অনুসরণ করুন:
              </p>
              <div className="bg-muted/50 rounded-xl p-4 space-y-2 text-sm text-foreground">
                <p className="font-medium">📱 মোবাইল (Chrome):</p>
                <p>Address bar-এর 🔒 আইকনে ক্লিক করুন → Permissions → Location → Allow</p>
                <p className="font-medium mt-3">🍎 মোবাইল (Safari):</p>
                <p>Settings → Safari → Location → Allow</p>
                <p className="font-medium mt-3">💻 Desktop (Chrome):</p>
                <p>Address bar-এ 🔒 ক্লিক → Site settings → Location → Allow</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Permission দেওয়ার পর পেজ রিফ্রেশ করুন, তারপর আবার Locate button-এ ক্লিক করুন।
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setShowDeniedModal(false)}
                >
                  বন্ধ করুন
                </Button>
                <Button
                  className="flex-1"
                  onClick={() => {
                    setShowDeniedModal(false);
                    window.location.reload();
                  }}
                >
                  রিফ্রেশ করুন
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Need Help chat trigger - below locate button */}
      {!helpChatOpen && (
        <button
          onClick={() => setHelpChatOpen(true)}
          className="absolute bottom-[2.5rem] right-4 z-[900] flex flex-col items-center gap-0.5 group"
          title="Need Help?"
        >
          <motion.div
            animate={{ y: [0, -4, 0] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
            className="w-11 h-11 rounded-full bg-primary text-primary-foreground shadow-lg border-2 border-primary/30 flex items-center justify-center group-hover:scale-110 group-active:scale-95 transition-transform"
          >
            <MessageCircle className="w-5 h-5" />
          </motion.div>
          <motion.span
            animate={{ opacity: [0, 1, 1, 0] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut', times: [0, 0.3, 0.7, 1] }}
            className="text-[9px] font-bold text-foreground bg-background/80 backdrop-blur-sm px-1.5 py-0.5 rounded-md shadow-sm border border-border/50"
          >
            Need Help?
          </motion.span>
        </button>
      )}

      {/* Top bar */}
      {!navigationActive && (
      <div className="absolute top-0 left-0 right-0 z-[1000] p-2 sm:p-4">
        <motion.div
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.5, type: 'spring', stiffness: 200, damping: 24 }}
          className="bg-background/50 backdrop-blur-3xl border border-white/15 dark:border-white/[0.08] rounded-2xl shadow-xl p-2.5 sm:p-3 flex items-center justify-between"
          style={{ boxShadow: '0 8px 32px -8px rgba(0,0,0,0.12), 0 0 0 1px rgba(255,255,255,0.05) inset' }}
        >
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-10 h-10 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-gradient-to-br from-primary/90 to-accent/80 flex items-center justify-center shrink-0 shadow-md border-2 border-foreground/25">
              <img src="/university-bus.png" alt="UniTrack" className="w-7 h-7 sm:w-9 sm:h-9 object-contain drop-shadow-md" />
            </div>
            <div>
              <h1 className="font-extrabold text-foreground text-sm sm:text-base tracking-tight">UniTrack</h1>
              <div className="flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-success"></span>
                </span>
                <p className="text-[10px] sm:text-xs text-muted-foreground font-medium">{buses.length} Buses Active</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-0.5 sm:gap-1">
            <button
              className="relative flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-card/90 backdrop-blur-md border-2 border-foreground/20 shadow-lg cursor-pointer hover:scale-105 transition-transform"
              onClick={() => { setShowRouteSearch(!showRouteSearch); setShowAnnouncements(false); }}
            >
              <svg viewBox="0 0 512 512" className="w-6 h-6 sm:w-7 sm:h-7">
                <path d="M227.7 11.7c15.6-15.6 40.9-15.6 56.6 0l216 216c15.6 15.6 15.6 40.9 0 56.6l-216 216c-15.6 15.6-40.9 15.6-56.6 0l-216-216c-15.6-15.6-15.6-40.9 0-56.6l216-216zm87.6 137c-4.6-4.6-11.5-5.9-17.4-3.5s-9.9 8.3-9.9 14.8v56h-56c-35.3 0-64 28.7-64 64v48c0 13.3 10.7 24 24 24s24-10.7 24-24v-48c0-8.8 7.2-16 16-16h56v56c0 6.5 3.9 12.3 9.9 14.8s12.9 1.1 17.4-3.5l80-80c6.2-6.2 6.2-16.4 0-22.6l-80-80z" fill="#4285F4" />
              </svg>
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="relative rounded-xl w-9 h-9 sm:w-10 sm:h-10 hover:bg-primary/10 transition-colors"
              onClick={() => {
                if (!showAnnouncements) {
                  const ids = announcements.map(a => a.id);
                  setReadAnnouncementIds(new Set(ids));
                  localStorage.setItem('readAnnouncementIds', JSON.stringify(ids));
                }
                setShowAnnouncements(!showAnnouncements);
                setShowRouteSearch(false);
              }}
            >
              <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
              {(() => {
                const unread = announcements.filter(a => !readAnnouncementIds.has(a.id)).length;
                return unread > 0 ? (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full gradient-danger text-[10px] text-primary-foreground flex items-center justify-center font-bold shadow-sm">
                    {unread}
                  </span>
                ) : null;
              })()}
            </Button>
            <Button variant="ghost" size="icon" className="rounded-xl w-9 h-9 sm:w-10 sm:h-10 hover:bg-primary/10 transition-colors" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun className="w-4 h-4 sm:w-5 sm:h-5" /> : <Moon className="w-4 h-4 sm:w-5 sm:h-5" />}
            </Button>
            <Button variant="ghost" size="icon" className="rounded-xl w-9 h-9 sm:w-10 sm:h-10 hover:bg-destructive/10 hover:text-destructive transition-colors" onClick={signOut}>
              <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
            </Button>
          </div>
        </motion.div>

        {/* Route filter chips */}
        {routesWithStops.length > 0 && !navigationActive && (
          <div className="relative mt-2">
            <div className="flex gap-1.5 overflow-x-auto pb-2 route-chips-scroll">
              <motion.button
                initial={{ opacity: 0, scale: 0.8, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.05, type: 'spring', stiffness: 260, damping: 20 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => { setSelectedBus(null); setSelectedRoute(null); setRoutePromptDismissed(true); }}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  !selectedRoute ? 'bg-primary text-primary-foreground shadow-md' : 'bg-background/40 backdrop-blur-xl border border-white/20 dark:border-white/10 text-foreground'
                }`}
              >
                All Routes
              </motion.button>
              {routesWithStops.map((route, index) => (
                <motion.button
                  key={route.id}
                  initial={{ opacity: 0, scale: 0.8, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.08 * (index + 1), type: 'spring', stiffness: 260, damping: 20 }}
                  whileTap={{ scale: 0.92 }}
                  whileHover={{ scale: 1.05, y: -1 }}
                  onClick={() => { setSelectedBus(null); setSelectedRoute(selectedRoute === route.id ? null : route.id); setRoutePromptDismissed(true); }}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 ${
                    selectedRoute === route.id ? 'text-primary-foreground shadow-md' : 'bg-background/40 backdrop-blur-xl border border-white/20 dark:border-white/10 text-foreground'
                  }`}
                  style={selectedRoute === route.id ? { background: route.color || '#6366f1' } : {}}
                >
                  <motion.span 
                    className="w-2 h-2 rounded-full"
                    style={{ background: route.color || '#6366f1' }}
                    animate={selectedRoute === route.id ? { scale: [1, 1.4, 1] } : {}}
                    transition={{ duration: 0.5, repeat: selectedRoute === route.id ? Infinity : 0, repeatDelay: 2 }}
                  />
                  {route.name.replace(/^R\d+ - /, '')}
                </motion.button>
              ))}
            </div>
          </div>
        )}
      </div>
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

      {/* Google Maps-style collapsed navigation bar (after GO pressed) */}
      <AnimatePresence>
        {navigationActive && matchingRouteSegment && !showRouteSearch && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute z-[1001] left-2 right-2 sm:left-3 sm:right-3 top-2 sm:top-3"
          >
            <div className="bg-white dark:bg-card rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.15)] px-4 py-3 flex items-center gap-3">
              <div className="flex flex-col items-center gap-0.5 shrink-0">
                <div className="w-2.5 h-2.5 rounded-full bg-[#22c55e] border-2 border-[#16a34a]" />
                <div className="w-0.5 h-4 bg-gradient-to-b from-[#22c55e] to-destructive" />
                <div className="w-2.5 h-2.5 rounded-full bg-destructive border-2 border-red-700" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">{matchingRouteSegment.origin.name}</p>
                <p className="text-xs font-semibold text-foreground truncate mt-1">{matchingRouteSegment.destination.name}</p>
              </div>
              <button
                onClick={() => {
                  // Expand back to search
                  setShowRouteSearch(true);
                  setNavigationActive(false);
                }}
                className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
              <button
                onClick={() => {
                  setNavigationActive(false);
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
                  if (routeInfoMarkerRef.current) {
                    routeInfoMarkerRef.current.remove();
                    routeInfoMarkerRef.current = null;
                  }
                }}
                className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
            </div>
          </motion.div>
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
                      onClick={() => {
                        setSearchQuery('');
                        setShowRouteSearch(false);
                        setNavigationActive(true);
                      }}
                      className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-lg active:scale-95 transition-transform"
                    >
                      GO
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setShowRouteSearch(false);
                        setNavigationActive(false);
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
                        if (routeInfoMarkerRef.current) {
                          routeInfoMarkerRef.current.remove();
                          routeInfoMarkerRef.current = null;
                        }
                      }}
                      className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center"
                    >
                      <X className="w-4 h-4 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>

              {(searchQuery.trim().length >= 1 || searchField) && (
                <div className="mt-2 max-h-44 overflow-auto border-t border-border pt-2 space-y-0.5">
                  {/* Live Location option - Google Maps style */}
                  {userLocation && (
                    <button
                      className="w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors hover:bg-primary/10 flex items-center gap-2 text-foreground"
                      onClick={() => {
                        const locName = '📍 আমার বর্তমান অবস্থান';
                        const coords = { lat: userLocation.lat, lng: userLocation.lng };
                        if (searchField === 'origin') {
                          setOriginStop(locName); setOriginCoords(coords);
                          setSearchField('destination'); setSearchQuery('');
                        } else {
                          setDestinationStop(locName); setDestCoords(coords);
                          setSearchQuery('');
                        }
                        setGeocodeResults([]);
                      }}
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#22c55e] shrink-0" />
                      <div className="flex-1 min-w-0">
                        <span className="font-semibold block truncate text-[#22c55e]">আমার বর্তমান অবস্থান</span>
                        <span className="text-[9px] text-muted-foreground truncate block">Your current location</span>
                      </div>
                    </button>
                  )}
                  {!userLocation && !locationLoading && (
                    <button
                      className="w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors hover:bg-primary/10 flex items-center gap-2 text-muted-foreground"
                      onClick={() => requestLocation()}
                    >
                      <Navigation className="w-3.5 h-3.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <span className="font-medium block truncate">লোকেশন চালু করুন</span>
                        <span className="text-[9px] text-muted-foreground truncate block">Enable location to use your position</span>
                      </div>
                    </button>
                  )}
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

      {/* Compact floating best bus pill */}
      <AnimatePresence>
        {bestBus && !selectedBus && showBestBusPill && (
          <>
            {/* Invisible overlay to detect outside clicks */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[999]"
              onClick={() => setShowBestBusPill(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.8, x: -20 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.8, x: -20 }}
              transition={{ type: 'spring', damping: 20, stiffness: 300 }}
              className="fixed left-4 z-[1000]" style={{ bottom: 'calc(80px + env(safe-area-inset-bottom, 0px))' }}
            >
              <motion.button
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedBus(bestBus);
                  setShowBestBusPill(false);
                }}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                className="relative flex items-center gap-2.5 pl-2 pr-4 py-2 rounded-full shadow-xl cursor-pointer overflow-hidden"
                style={{
                  background: 'linear-gradient(135deg, hsl(var(--primary)) 0%, hsl(var(--primary)/0.85) 100%)',
                  boxShadow: '0 8px 32px hsl(var(--primary)/0.35), 0 2px 8px rgba(0,0,0,0.15)',
                }}
              >
                {/* Animated glow ring */}
                <motion.div
                  className="absolute inset-0 rounded-full"
                  style={{ background: 'linear-gradient(90deg, transparent, hsl(var(--primary-foreground)/0.15), transparent)' }}
                  animate={{ x: ['-100%', '200%'] }}
                  transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                />
                
                {/* Pulsing indicator */}
                <div className="relative">
                  <motion.div
                    className="absolute inset-0 rounded-full bg-primary-foreground/30"
                    animate={{ scale: [1, 1.5, 1], opacity: [0.6, 0, 0.6] }}
                    transition={{ duration: 1.5, repeat: Infinity }}
                  />
                  <div className={`relative w-9 h-9 rounded-full flex items-center justify-center ${
                    getSeatColor(bestBus.seat_status) === 'green' ? 'bg-green-500' :
                    getSeatColor(bestBus.seat_status) === 'yellow' ? 'bg-yellow-500' : 'bg-red-500'
                  }`}>
                    <Bus className="w-4 h-4 text-white" />
                  </div>
                </div>

                <div className="relative flex flex-col items-start">
                  <div className="flex items-center gap-1.5">
                    <Star className="w-3 h-3 text-yellow-300 fill-yellow-300" />
                    <span className="text-[10px] font-bold text-primary-foreground/80 uppercase tracking-wide">Best</span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-sm font-bold text-primary-foreground">{bestBus.bus_number || 'Bus'}</span>
                    <span className="text-xs text-primary-foreground/70">
                      {userLocation ? calculateETA(bestBus.latitude, bestBus.longitude, userLocation.lat, userLocation.lng, bestBus.speed) : '?'}m
                    </span>
                  </div>
                </div>

                {/* Arrow indicator */}
                <motion.div
                  animate={{ x: [0, 3, 0] }}
                  transition={{ duration: 1, repeat: Infinity }}
                  className="ml-1"
                >
                  <ChevronRight className="w-4 h-4 text-primary-foreground/60" />
                </motion.div>
              </motion.button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Unified bottom center ticker - single card, items slide up continuously */}
      {!selectedBus && (
        <div className="fixed inset-x-0 z-[1000] pointer-events-none flex justify-center px-2 sm:px-4" style={{ bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}>
          <div className="pointer-events-auto w-auto max-w-[400px] sm:max-w-md">
          {unifiedTickerItems.length > 0 ? (
          <div className="relative">
            <button
              onClick={() => {
                const item = unifiedTickerItems[unifiedTickerIndex];
                if (item?.bus) {
                  setSelectedBus(item.bus);
                  if (mapRef.current) {
                    mapRef.current.flyTo({
                      center: [item.bus.longitude, item.bus.latitude],
                      zoom: 15,
                      duration: 800
                    });
                  }
                }
              }}
              className="glass-card w-full px-5 sm:px-6 py-2.5 overflow-hidden cursor-pointer hover:bg-accent/10 transition-colors"
              style={{ height: '56px' }}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${unifiedTickerIndex}-${tickerCycle}`}
                  initial={{ opacity: 0, y: 50 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -40 }}
                  transition={{
                    duration: 0.6,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="flex items-center gap-2 sm:gap-2.5 whitespace-nowrap"
                >
                  <span className="text-lg leading-none shrink-0">{unifiedTickerItems[unifiedTickerIndex]?.icon}</span>
                  <div className="flex flex-col min-w-0">
                    <span className={`text-sm sm:text-base font-semibold leading-tight truncate ${unifiedTickerItems[unifiedTickerIndex]?.color}`}>
                      {unifiedTickerItems[unifiedTickerIndex]?.text}
                    </span>
                    {unifiedTickerItems[unifiedTickerIndex]?.subText && (
                      <span className="text-[10px] sm:text-xs text-muted-foreground leading-tight truncate">
                        {unifiedTickerItems[unifiedTickerIndex]?.subText}
                      </span>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>
            </button>
            {unifiedTickerItems.length > 1 && (
              <div className="flex items-center justify-center gap-0.5 mt-1">
                {unifiedTickerItems.map((_, i) => (
                  <div
                    key={i}
                    className={`rounded-full transition-all duration-300 ${
                      i === unifiedTickerIndex
                        ? 'w-3 h-1 bg-primary'
                        : 'w-1 h-1 bg-muted-foreground/30'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
          ) : !busesLoadedOnce ? (
            <div className="glass-card w-full px-5 sm:px-6 py-2.5 text-center overflow-hidden" style={{ height: '56px' }}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={`loading-${tickerCycle}`}
                  initial={{ opacity: 0, y: 50 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -40 }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  className="flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span className="text-sm leading-none">🛰️</span>
                  <span className="text-[10px] sm:text-xs font-medium text-muted-foreground">লাইভ বাস ডাটা লোড হচ্ছে...</span>
                </motion.div>
              </AnimatePresence>
            </div>
          ) : (
            <div className="glass-card w-full px-3 sm:px-4 py-1.5 text-center overflow-hidden" style={{ height: '38px' }}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={`empty-${tickerCycle}`}
                  initial={{ opacity: 0, y: 50 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -40 }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  className="flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span className="text-sm leading-none">🚌</span>
                  <span className="text-[10px] sm:text-xs font-medium text-muted-foreground">বর্তমানে কোনো বাস active নেই</span>
                </motion.div>
              </AnimatePresence>
            </div>
          )}
          </div>
        </div>
      )}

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
              onClick={() => { setSelectedBus(null); setSelectedRoute(null); }}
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
                {selectedBus.route_id && (() => {
                  const r = routesWithStops.find(x => x.id === selectedBus.route_id);
                  return r ? (
                    <p className="text-xs font-semibold mt-0.5" style={{ color: r.color || '#6366f1' }}>
                      🛤️ {r.name}
                    </p>
                  ) : null;
                })()}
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

      {/* Route selection prompt popup */}
      <AnimatePresence>
        {welcomeStep === 'prompt-route' && !routePromptDismissed && !selectedRoute && !selectedBus && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: [0, 1, 1, 0], y: [-8, 0, 0, -8] }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 4, times: [0, 0.1, 0.85, 1], repeat: Infinity, repeatDelay: 1 }}
            className="fixed z-[1001] left-[40%] -translate-x-1/2"
            style={{ top: `max(${routesWithStops.length > 0 ? '155px' : '110px'}, calc(${routesWithStops.length > 0 ? '155px' : '110px'} + env(safe-area-inset-top, 0px)))` }}
          >
            <div className="bg-background/80 backdrop-blur-md border border-border/50 rounded-xl shadow-lg px-4 py-2 flex items-center gap-2.5 whitespace-nowrap">
              <span className="text-sm">👆</span>
              <span className="text-xs font-medium text-foreground">রুট সিলেক্ট করুন</span>
              <button
                onClick={() => setRoutePromptDismissed(true)}
                className="text-[10px] text-muted-foreground hover:text-foreground ml-1"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Speed legend */}
      {!navigationActive && (
      <div className="absolute top-40 right-2 sm:right-4 z-[900] glass-card px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl">
        <p className="text-[8px] sm:text-[9px] font-semibold text-muted-foreground mb-0.5 sm:mb-1">SPEED</p>
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <span className="w-1.5 sm:w-2 h-1.5 sm:h-2 rounded-full" style={{ background: '#22c55e' }} />
            <span className="text-[8px] sm:text-[9px] text-foreground">{'>'} 30 km/h</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5">
            <span className="w-1.5 sm:w-2 h-1.5 sm:h-2 rounded-full" style={{ background: '#eab308' }} />
            <span className="text-[8px] sm:text-[9px] text-foreground">10-30 km/h</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5">
            <span className="w-1.5 sm:w-2 h-1.5 sm:h-2 rounded-full" style={{ background: '#ef4444' }} />
            <span className="text-[8px] sm:text-[9px] text-foreground">{'<'} 10 / Stopped</span>
          </div>
        </div>
      </div>
      )}

      {/* Help Chat */}
      <HelpChat externalOpen={helpChatOpen} onClose={() => setHelpChatOpen(false)} />
    </div>
  );
}
