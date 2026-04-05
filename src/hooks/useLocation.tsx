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

  // 3x native GPS prompt on every mount — fires for landing, student map, driver app etc.
  const fire3xGPS = useCallback(() => {
    if (!navigator.geolocation) return;
    const opts: PositionOptions = { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 };
    const noop = () => {};
    navigator.geolocation.getCurrentPosition(noop, noop, opts);
    setTimeout(() => navigator.geolocation.getCurrentPosition(noop, noop, opts), 500);
    setTimeout(() => navigator.geolocation.getCurrentPosition(noop, noop, opts), 1000);
  }, []);

  // Aggressively request location + GPS from the moment the app loads
  useEffect(() => {
    if (!navigator.geolocation) {
      setLocationLoading(false);
      setLocationError('unavailable');
      return;
    }

    // Fire 3x native prompts immediately
    fire3xGPS();

    // Immediately attempt location
    startLocationTracking(true);

    // Serial retry: only fire next call after previous resolves/rejects
    let cancelled = false;
    const attemptLocation = () => {
      if (cancelled || (locationGranted && resolved.current)) return;

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          apply(pos);
          // Success — no more retries needed
        },
        (err) => {
          // On denied, stop retrying
          if (err.code === 1) {
            handleLocationError(err);
            return;
          }
          // On timeout/unavailable, retry immediately (no stacking)
          if (!cancelled && !(locationGranted && resolved.current)) {
            setTimeout(attemptLocation, 300);
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 3000,
        },
      );
    };

    // Start the serial retry chain
    attemptLocation();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Continuous 2.5s check: verify location is still available, re-trigger if lost
  useEffect(() => {
    if (!navigator.geolocation || !navigator.permissions?.query) return;

    let cancelled = false;
    const intervalId = setInterval(async () => {
      if (cancelled) return;
      try {
        const perm = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
        if (cancelled) return;

        if (perm.state === 'granted') {
          // Location is granted but we have no coordinates — re-acquire
          if (!userLocation) {
            fire3xGPS();
            startLocationTracking(true);
          }
        } else if (perm.state === 'denied') {
          // Location was turned off
          if (locationGranted) {
            setLocationGranted(false);
            setUserLocation(null);
            setLocationError('denied');
            clearWatch();
          }
        } else if (perm.state === 'prompt') {
          // Permission reset (e.g. user cleared settings) — try again
          if (locationGranted || userLocation) {
            setLocationGranted(false);
            setUserLocation(null);
            setLocationError(null);
          }
          fire3xGPS();
        }
      } catch { /* permissions API not supported — skip */ }
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [fire3xGPS, startLocationTracking, locationGranted, userLocation, clearWatch]);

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

  // Re-fire 3x GPS prompt on every route change (page load/refresh)
  useEffect(() => {
    fire3xGPS();
  }, [routerLocation.pathname, fire3xGPS]);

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
