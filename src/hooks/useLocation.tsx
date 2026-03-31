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

  const startLocationTracking = () => {
    if (!navigator.geolocation) { setLocationLoading(false); return; }
    if (requested.current && resolved.current) return;
    requested.current = true;

    let watchId: number | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const apply = (p: GeolocationPosition) => {
      resolved.current = true;
      setUserLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
      setLocationGranted(true);
      setLocationLoading(false);
    };

    // Single getCurrentPosition call — this is what triggers the browser permission prompt
    navigator.geolocation.getCurrentPosition(
      apply,
      (err) => {
        console.warn('[Location] getCurrentPosition error:', err.message);
        if (err.code === 1) { // PERMISSION_DENIED
          setLocationLoading(false);
        }
      },
      { enableHighAccuracy: true, maximumAge: 30000, timeout: 10000 }
    );

    // Also start a watchPosition for continuous updates
    watchId = navigator.geolocation.watchPosition(
      apply,
      (err) => {
        console.warn('[Location] watchPosition error:', err.message);
        if (err.code === 1) {
          setLocationLoading(false);
        }
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );

    // Listen for permission changes
    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((perm) => {
      perm.onchange = () => {
        if (perm.state === 'granted' || perm.state === 'prompt') {
          resolved.current = false;
          navigator.geolocation.getCurrentPosition(apply, () => {}, {
            enableHighAccuracy: true, maximumAge: 0, timeout: 10000,
          });
        } else {
          setLocationLoading(false);
        }
      };
      if (perm.state === 'denied') setLocationLoading(false);
    }).catch(() => {});

    // On visibility change, do a fresh getCurrentPosition
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        navigator.geolocation.getCurrentPosition(apply, () => {}, {
          enableHighAccuracy: true, maximumAge: 0, timeout: 10000,
        });
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (retryTimer) clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  };

  // Auto-start location tracking when provider mounts
  useEffect(() => {
    const cleanup = startLocationTracking();
    return cleanup;
  }, []);

  // Public method components can call to re-trigger location request
  const requestLocation = () => {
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
