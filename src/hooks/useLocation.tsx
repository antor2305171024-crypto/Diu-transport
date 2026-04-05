import { createContext, useCallback, useContext, useEffect, useState, useRef, type ReactNode } from 'react';
import { useLocation as useRouterLocation } from 'react-router-dom';

interface LocationContextType {
  userLocation: { lat: number; lng: number } | null;
  locationGranted: boolean;
  locationLoading: boolean;
  locationError: 'denied' | 'unavailable' | 'timeout' | null;
  requestLocation: () => void;
}

const LocationContext = createContext<LocationContextType>({
  userLocation: null,
  locationGranted: false,
  locationLoading: false,
  locationError: null,
  requestLocation: () => {},
});

export function LocationProvider({ children }: { children: ReactNode }) {
  const routerLocation = useRouterLocation();
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationGranted, setLocationGranted] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState<'denied' | 'unavailable' | 'timeout' | null>(null);
  const resolved = useRef(false);
  const requested = useRef(false);

  const watchIdRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(0);

  const clearWatch = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const apply = useCallback((p: GeolocationPosition) => {
    resolved.current = true;
    requested.current = true;
    lastUpdateRef.current = Date.now();
    setUserLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
    setLocationGranted(true);
    setLocationLoading(false);
    setLocationError(null);
  }, []);

  const syncPermissionState = useCallback((state: PermissionState) => {
    if (state === 'granted') {
      setLocationGranted(true);
      setLocationError(null);
      return;
    }

    setLocationGranted(false);
    setLocationLoading(false);

    if (state === 'prompt') {
      setLocationError(null);
      return;
    }

    clearWatch();
    setUserLocation(null);
    setLocationError('denied');
  }, [clearWatch]);

  const handleLocationError = useCallback((err: GeolocationPositionError) => {
    console.warn('[Location] geolocation error:', err.message);
    setLocationLoading(false);

    if (err.code === 1) {
      clearWatch();
      setLocationGranted(false);
      setUserLocation(null);
      setLocationError('denied');
      return;
    }

    if (err.code === 2) {
      setUserLocation(null);
      setLocationError('unavailable');
      return;
    }

    setLocationError('timeout');
  }, [clearWatch]);

  const doFreshCheck = useCallback((options?: PositionOptions) => {
    if (!navigator.geolocation) {
      setLocationLoading(false);
      setLocationError('unavailable');
      return;
    }

    setLocationLoading(true);
    setLocationError(null);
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
    if (!navigator.geolocation) {
      setLocationLoading(false);
      setLocationError('unavailable');
      return;
    }

    if (!forceFresh && requested.current && resolved.current) return;

    requested.current = true;
    setLocationLoading(true);
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(apply, handleLocationError, {
      enableHighAccuracy: true,
      maximumAge: forceFresh ? 0 : 30000,
      timeout: 10000,
    });

    clearWatch();
    watchIdRef.current = navigator.geolocation.watchPosition(apply, handleLocationError, {
      enableHighAccuracy: true,
      maximumAge: forceFresh ? 0 : 10000,
      timeout: 15000,
    });
  }, [apply, clearWatch, handleLocationError]);

  useEffect(() => {
    if (!navigator.geolocation) {
      setLocationLoading(false);
      setLocationError('unavailable');
      return;
    }

    if (!navigator.permissions?.query) return;

    let cancelled = false;
    let permissionStatus: PermissionStatus | null = null;

    navigator.permissions.query({ name: 'geolocation' as PermissionName }).then((perm) => {
      if (cancelled) return;

      permissionStatus = perm;
      const applyPermissionState = () => syncPermissionState(perm.state);
      applyPermissionState();
      perm.onchange = applyPermissionState;
    }).catch(() => {});

    return () => {
      cancelled = true;
      if (permissionStatus) permissionStatus.onchange = null;
    };
  }, [syncPermissionState]);

  // Aggressively request location + GPS from the moment the app loads
  useEffect(() => {
    if (!navigator.geolocation) {
      setLocationLoading(false);
      setLocationError('unavailable');
      return;
    }

    // Immediately attempt location — triggers both browser permission AND native GPS prompt
    startLocationTracking(true);

    // Keep hammering every 1.5s until we have a resolved position
    const retryInterval = setInterval(() => {
      if (locationGranted && resolved.current) {
        clearInterval(retryInterval);
        return;
      }

      if (navigator.permissions?.query) {
        navigator.permissions.query({ name: 'geolocation' as PermissionName }).then((perm) => {
          if (perm.state === 'denied') {
            clearInterval(retryInterval);
            return;
          }
          // For 'granted' but no position yet — GPS is off, keep triggering native prompt
          // For 'prompt' — keep asking browser permission
          navigator.geolocation.getCurrentPosition(apply, handleLocationError, {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 5000,
          });
        }).catch(() => {
          navigator.geolocation.getCurrentPosition(apply, handleLocationError, {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 5000,
          });
        });
      } else {
        navigator.geolocation.getCurrentPosition(apply, handleLocationError, {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 5000,
        });
      }
    }, 1500);

    return () => clearInterval(retryInterval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const STALE_THRESHOLD = 2 * 60 * 1000; // 2 minutes

    const onVisible = () => {
      if (document.visibilityState === 'visible' && locationGranted) {
        const staleDuration = Date.now() - lastUpdateRef.current;
        doFreshCheck();
        if (staleDuration > STALE_THRESHOLD) {
          requested.current = false;
          resolved.current = false;
          setLocationLoading(true);
          startLocationTracking(true);
        }
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [doFreshCheck, locationGranted, startLocationTracking]);

  useEffect(() => {
    if (routerLocation.pathname !== '/map') {
      clearWatch();
      setLocationLoading(false);
      return;
    }

    if (!locationGranted) return;

    requested.current = false;
    resolved.current = false;
    startLocationTracking(true);
  }, [clearWatch, locationGranted, routerLocation.pathname, startLocationTracking]);

  useEffect(() => () => clearWatch(), [clearWatch]);

  const requestLocation = useCallback(() => {
    requested.current = false;
    resolved.current = false;
    startLocationTracking(true);
  }, [startLocationTracking]);

  return (
    <LocationContext.Provider value={{ userLocation, locationGranted, locationLoading, locationError, requestLocation }}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  return useContext(LocationContext);
}
