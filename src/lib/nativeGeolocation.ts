/**
 * Unified geolocation helper.
 * - On native (Capacitor): uses @capacitor/geolocation which keeps tracking
 *   when the screen is locked / app is in background (with proper OS permissions).
 * - On web: falls back to navigator.geolocation.
 */
import { Capacitor } from '@capacitor/core';
import { Geolocation, type PositionOptions as CapPositionOptions } from '@capacitor/geolocation';

export interface SimplePosition {
  lat: number;
  lng: number;
  accuracy?: number;
  speed?: number | null;
  heading?: number | null;
  timestamp: number;
}

export const isNative = () => Capacitor.isNativePlatform();

const toSimple = (p: { coords: { latitude: number; longitude: number; accuracy?: number; speed?: number | null; heading?: number | null }; timestamp: number }): SimplePosition => ({
  lat: p.coords.latitude,
  lng: p.coords.longitude,
  accuracy: p.coords.accuracy,
  speed: p.coords.speed,
  heading: p.coords.heading,
  timestamp: p.timestamp,
});

/** Request location permission. On native, prompts the user. */
export async function ensureLocationPermission(): Promise<boolean> {
  if (!isNative()) return true;
  try {
    const status = await Geolocation.checkPermissions();
    if (status.location === 'granted') return true;
    const req = await Geolocation.requestPermissions({ permissions: ['location'] });
    return req.location === 'granted';
  } catch (e) {
    console.warn('[nativeGeolocation] permission error', e);
    return false;
  }
}

/** Get a single fresh position. */
export async function getCurrentPosition(opts?: { highAccuracy?: boolean; timeout?: number }): Promise<SimplePosition> {
  const enableHighAccuracy = opts?.highAccuracy ?? true;
  const timeout = opts?.timeout ?? 10000;

  if (isNative()) {
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy, timeout, maximumAge: 0 } as CapPositionOptions);
    return toSimple(pos);
  }

  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Geolocation not supported'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(toSimple(p)),
      (e) => reject(e),
      { enableHighAccuracy, timeout, maximumAge: 0 },
    );
  });
}

export type WatchHandle = { stop: () => Promise<void> | void };

/**
 * Continuously watch position. On native this keeps running when the
 * screen locks (Capacitor Geolocation plugin manages OS-level wakelocks
 * with foreground service on Android).
 */
export async function watchPosition(
  onUpdate: (pos: SimplePosition) => void,
  onError?: (err: unknown) => void,
  opts?: { highAccuracy?: boolean },
): Promise<WatchHandle> {
  const enableHighAccuracy = opts?.highAccuracy ?? true;

  if (isNative()) {
    const id = await Geolocation.watchPosition(
      { enableHighAccuracy } as CapPositionOptions,
      (pos, err) => {
        if (err) { onError?.(err); return; }
        if (pos) onUpdate(toSimple(pos));
      },
    );
    return { stop: () => Geolocation.clearWatch({ id }) };
  }

  if (!navigator.geolocation) {
    onError?.(new Error('Geolocation not supported'));
    return { stop: () => {} };
  }
  const watchId = navigator.geolocation.watchPosition(
    (p) => onUpdate(toSimple(p)),
    (e) => onError?.(e),
    { enableHighAccuracy },
  );
  return { stop: () => navigator.geolocation.clearWatch(watchId) };
}
