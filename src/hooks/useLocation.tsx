import { createContext, useCallback, useContext, useEffect, useState, useRef, type ReactNode } from 'react';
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
  const routerLocation = useRouterLocation();
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationGranted, setLocationGranted] = useState(false);
  const [locationLoading, setLocationLoading] = useState(true);
  const resolved = useRef(false);
  const requested = useRef(false);

  const watchIdRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(0);

  const apply = useCallback((p: GeolocationPosition) => {
    resolved.current = true;
    lastUpdateRef.current = Date.now();
    setUserLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
    setLocationGranted(true);
    setLocationLoading(false);
  }, []);

  const handleLocationError = useCallback((err: GeolocationPositionError) => {
    console.warn('[Location] geolocation error:', err.message);
    if (err.code === 1) {
      setLocationGranted(false);
      setLocationLoading(false);
    }
  }, []);

  const doFreshCheck = useCallback((options?: PositionOptions) => {
    if (!navigator.geolocation) {
      setLocationLoading(false);
      return;
    }

    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      apply,
      handleLocationError,
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 10000,
        ...options,
      },
    );
  }, [apply, handleLocationError]);

  const startLocationTracking = useCallback((forceFresh = false) => {
    if (!navigator.geolocation) { setLocationLoading(false); return; }
    if (!forceFresh && requested.current && resolved.current) return;
    requested.current = true;
    setLocationLoading(true);

    // Single getCurrentPosition — triggers browser permission prompt
    navigator.geolocation.getCurrentPosition(apply, handleLocationError, {
      enableHighAccuracy: true,
      maximumAge: forceFresh ? 0 : 30000,
      timeout: 10000,
    });

    // Continuous tracking
    if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current = navigator.geolocation.watchPosition(apply, handleLocationError, {
      enableHighAccuracy: true,
      maximumAge: forceFresh ? 0 : 10000,
      timeout: 15000,
    });

    // Permission changes
    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((perm) => {
      perm.onchange = () => {
        if (perm.state === 'granted' || perm.state === 'prompt') {
          resolved.current = false;
          doFreshCheck({ maximumAge: 0 });
        } else {
          setLocationGranted(false);
          setLocationLoading(false);
        }
      };
      if (perm.state === 'denied') {
        setLocationGranted(false);
        setLocationLoading(false);
      }
    }).catch(() => {});
  }, [apply, doFreshCheck, handleLocationError]);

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
  }, [startLocationTracking]);

  useEffect(() => {
    if (routerLocation.pathname !== '/map') return;

    requested.current = false;
    resolved.current = false;
    startLocationTracking(true);
  }, [routerLocation.pathname, startLocationTracking]);

  // Public method — forces a fresh location check regardless of state
  const requestLocation = useCallback(() => {
    requested.current = false;
    resolved.current = false;
    startLocationTracking(true);
  }, [startLocationTracking]);

  return (
    <LocationContext.Provider value={{ userLocation, locationGranted, locationLoading, requestLocation }}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  return useContext(LocationContext);
}
