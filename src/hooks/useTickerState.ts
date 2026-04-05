import { useEffect, useState, useMemo } from 'react';
import { getSeatColor, getSeatLabel, calculateETA, getDistanceKm } from '@/lib/types';
import type { BusWithDetails } from '@/hooks/useBusAndRouteData';

interface TickerItem {
  type: 'bus' | 'prediction';
  icon: string;
  text: string;
  color: string;
  subText?: string;
  bus?: BusWithDetails;
  seatStatus?: string;
  isLocationWarning?: boolean;
}

export function useTickerState(
  buses: BusWithDetails[],
  userLocation: { lat: number; lng: number } | null,
  locationMessage?: string | null,
) {
  const [index, setIndex] = useState(0);
  const [cycle, setCycle] = useState(0);

  const items: TickerItem[] = useMemo(() => {
    const result: TickerItem[] = [];

    // Inject location warning message into ticker rotation
    if (locationMessage) {
      result.push({
        type: 'prediction',
        icon: '📍',
        text: locationMessage,
        color: 'text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]',
        isLocationWarning: true,
      });
    }

    if (buses.length === 0) return result;

    const sorted = userLocation
      ? [...buses].sort((a, b) => {
          const dA = getDistanceKm(userLocation.lat, userLocation.lng, a.latitude, a.longitude);
          const dB = getDistanceKm(userLocation.lat, userLocation.lng, b.latitude, b.longitude);
          return dA - dB;
        })
      : [...buses];

    sorted.forEach(bus => {
      if (userLocation) {
        const dist = getDistanceKm(userLocation.lat, userLocation.lng, bus.latitude, bus.longitude).toFixed(1);
        const eta = calculateETA(bus.latitude, bus.longitude, userLocation.lat, userLocation.lng, bus.speed);
        result.push({
          type: 'bus',
          icon: '🚌',
          text: `${bus.bus_number || 'Bus'} • ${dist} km • ~${eta} min`,
          color: 'text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]',
          subText: getSeatLabel(bus.seat_status),
          bus,
          seatStatus: bus.seat_status,
        });
        result.push({
          type: 'prediction',
          icon: '⏱️',
          text: `${bus.bus_number || 'Bus'} arriving in ${eta} min`,
          color: 'text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]',
          bus,
        });
      } else {
        result.push({
          type: 'bus',
          icon: '🚌',
          text: `${bus.bus_number || 'Bus'} • Active`,
          color: 'text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]',
          subText: getSeatLabel(bus.seat_status),
          bus,
          seatStatus: bus.seat_status,
        });
      }
      const seatColor = getSeatColor(bus.seat_status);
      if (seatColor === 'red') {
        result.push({
          type: 'prediction',
          icon: '🔴',
          text: `${bus.bus_number || 'Bus'} ${getSeatLabel(bus.seat_status).toLowerCase()}`,
          color: 'text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]',
          bus,
        });
      }
    });

    return result;
  }, [buses, userLocation, locationMessage]);

  // Auto-cycle
  useEffect(() => {
    const interval = setInterval(() => {
      setIndex(i => (items.length > 1 ? (i + 1) % items.length : 0));
      setCycle(c => c + 1);
    }, 3500);
    return () => clearInterval(interval);
  }, [items.length]);

  // Bounds check
  useEffect(() => {
    if (index >= items.length) setIndex(0);
  }, [index, items.length]);

  return { items, index, cycle };
}
