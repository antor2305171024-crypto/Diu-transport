import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface LocationContextType {
  userLocation: { lat: number; lng: number } | null;
  locationGranted: boolean;
  locationLoading: boolean;
}

const LocationContext = createContext<LocationContextType>({
  userLocation: null,
  locationGranted: false,
  locationLoading: true,
});

export function LocationProvider({ children }: { children: ReactNode }) {
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationGranted, setLocationGranted] = useState(false);
  const [locationLoading, setLocationLoading] = useState(true);

  useEffect(() => {
    if (!navigator.geolocation) {
      setLocationLoading(false);
      return;
    }

    let watchId: number | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let mounted = true;

    const startWatch = () => {
      if (!mounted) return;
      // Clear previous watch if any
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (!mounted) return;
          setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setLocationGranted(true);
          setLocationLoading(false);
        },
        () => {
          if (!mounted) return;
          // On error, retry after 1.5s
          retryTimer = setTimeout(startWatch, 1500);
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
      );
    };

    // Listen for permission changes (e.g. user grants after prompt)
    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((perm) => {
      if (!mounted) return;
      perm.onchange = () => {
        if (perm.state === 'granted') {
          startWatch();
        }
      };
      // Don't start if explicitly denied
      if (perm.state !== 'denied') {
        startWatch();
      } else {
        setLocationLoading(false);
      }
    }).catch(() => {
      // permissions API not supported, just start directly
      startWatch();
    });

    // Also retry on window focus (e.g. user switches back to tab)
    const onFocus = () => startWatch();
    window.addEventListener('focus', onFocus);

    return () => {
      mounted = false;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (retryTimer !== null) clearTimeout(retryTimer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return (
    <LocationContext.Provider value={{ userLocation, locationGranted, locationLoading }}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  return useContext(LocationContext);
}
