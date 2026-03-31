import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from 'react';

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
  const resolved = useRef(false);

  useEffect(() => {
    if (!navigator.geolocation) { setLocationLoading(false); return; }

    let mounted = true;
    let watchId: number | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let hammerInterval: ReturnType<typeof setInterval> | null = null;

    const apply = (p: GeolocationPosition) => {
      if (!mounted) return;
      resolved.current = true;
      setUserLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
      setLocationGranted(true);
      setLocationLoading(false);
      // Stop hammering once we have a fix
      if (hammerInterval) { clearInterval(hammerInterval); hammerInterval = null; }
    };

    const oneShot = () => {
      if (!mounted) return;
      navigator.geolocation.getCurrentPosition(apply, () => {}, {
        enableHighAccuracy: true, maximumAge: 0, timeout: 3000,
      });
    };

    const startWatch = () => {
      if (!mounted) return;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);

      // Immediate one-shot for fastest first fix
      oneShot();

      // Continuous watch
      watchId = navigator.geolocation.watchPosition(apply, () => {
        // On error, retry watch after short delay
        if (mounted && !resolved.current) {
          retryTimer = setTimeout(startWatch, 500);
        }
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 });
    };

    // Start immediately
    startWatch();

    // Hammer with rapid one-shots every 400ms until we get a fix
    hammerInterval = setInterval(() => {
      if (resolved.current || !mounted) {
        if (hammerInterval) { clearInterval(hammerInterval); hammerInterval = null; }
        return;
      }
      oneShot();
    }, 400);

    // Re-trigger on permission change
    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((perm) => {
      if (!mounted) return;
      perm.onchange = () => {
        if (perm.state === 'granted' || perm.state === 'prompt') {
          resolved.current = false;
          startWatch();
        } else {
          setLocationLoading(false);
        }
      };
      if (perm.state === 'denied') setLocationLoading(false);
    }).catch(() => {});

    // Re-trigger on tab focus / visibility change
    const onVisible = () => {
      if (document.visibilityState === 'visible' && mounted) {
        oneShot();
        if (!resolved.current) startWatch();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', () => { if (mounted) oneShot(); });

    return () => {
      mounted = false;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (retryTimer) clearTimeout(retryTimer);
      if (hammerInterval) clearInterval(hammerInterval);
      document.removeEventListener('visibilitychange', onVisible);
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
