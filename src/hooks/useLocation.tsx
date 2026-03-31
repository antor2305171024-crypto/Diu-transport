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
    if (!navigator.geolocation) { setLocationLoading(false); return; }

    let mounted = true, watchId: number | null = null, retry: ReturnType<typeof setTimeout> | null = null;

    const apply = (p: GeolocationPosition) => {
      if (!mounted) return;
      setUserLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
      setLocationGranted(true);
      setLocationLoading(false);
    };

    const start = () => {
      if (!mounted) return;
      // Immediate one-shot for fastest first fix
      navigator.geolocation.getCurrentPosition(apply, () => {
        if (mounted) retry = setTimeout(start, 700);
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 2500 });

      // Continuous watch in parallel
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      watchId = navigator.geolocation.watchPosition(apply, () => {
        if (mounted) retry = setTimeout(start, 700);
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 });
    };

    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((perm) => {
      if (!mounted) return;
      perm.onchange = start;
      if (perm.state !== 'denied') start(); else setLocationLoading(false);
    }).catch(() => start());

    return () => {
      mounted = false;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (retry) clearTimeout(retry);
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
