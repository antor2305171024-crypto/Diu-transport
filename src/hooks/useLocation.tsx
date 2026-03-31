import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from 'react';
import { useLocation as useRouterLocation } from 'react-router-dom';

interface LocationContextType {
  userLocation: { lat: number; lng: number } | null;
  locationGranted: boolean;
  locationLoading: boolean;
  requestLocation: () => void;
}

const LocationContext = createContext<LocationContextType>({
  userLocation: null,
  locationGranted: false,
  locationLoading: true,
  requestLocation: () => {},
});

export function LocationProvider({ children }: { children: ReactNode }) {
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationGranted, setLocationGranted] = useState(false);
  const [locationLoading, setLocationLoading] = useState(true);
  const resolved = useRef(false);
  const requested = useRef(false);

  const watchIdRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(0);

  const apply = (p: GeolocationPosition) => {
    resolved.current = true;
    lastUpdateRef.current = Date.now();
    setUserLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
    setLocationGranted(true);
    setLocationLoading(false);
  };

  const doFreshCheck = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(apply, (err) => {
      console.warn('[Location] fresh check error:', err.message);
      if (err.code === 1) setLocationLoading(false);
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
  };

  const startLocationTracking = () => {
    if (!navigator.geolocation) { setLocationLoading(false); return; }
    if (requested.current && resolved.current) return;
    requested.current = true;

    // Single getCurrentPosition — triggers browser permission prompt
    navigator.geolocation.getCurrentPosition(apply, (err) => {
      console.warn('[Location] getCurrentPosition error:', err.message);
      if (err.code === 1) setLocationLoading(false);
    }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 10000 });

    // Continuous tracking
    if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current = navigator.geolocation.watchPosition(apply, (err) => {
      console.warn('[Location] watchPosition error:', err.message);
      if (err.code === 1) setLocationLoading(false);
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });

    // Permission changes
    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((perm) => {
      perm.onchange = () => {
        if (perm.state === 'granted' || perm.state === 'prompt') {
          resolved.current = false;
          doFreshCheck();
        } else {
          setLocationLoading(false);
        }
      };
      if (perm.state === 'denied') setLocationLoading(false);
    }).catch(() => {});
  };

  // On visibility change or returning from inactivity — always do a fresh location check
  useEffect(() => {
    const STALE_THRESHOLD = 2 * 60 * 1000; // 2 minutes

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        const staleDuration = Date.now() - lastUpdateRef.current;
        // Always do a fresh check when returning
        doFreshCheck();
        // If location is stale, restart full tracking
        if (staleDuration > STALE_THRESHOLD) {
          requested.current = false;
          resolved.current = false;
          setLocationLoading(true);
          startLocationTracking();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Auto-start location tracking when provider mounts
  useEffect(() => {
    startLocationTracking();
    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    };
  }, []);

  // Public method — forces a fresh location check regardless of state
  const requestLocation = () => {
    doFreshCheck();
    if (!resolved.current) {
      requested.current = false;
      startLocationTracking();
    }
  };

  return (
    <LocationContext.Provider value={{ userLocation, locationGranted, locationLoading, requestLocation }}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  return useContext(LocationContext);
}
