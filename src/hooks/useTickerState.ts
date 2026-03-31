import { useEffect, useState, useMemo, useRef } from 'react';
import { getSeatColor, getSeatLabel, calculateETA, getDistanceKm } from '@/lib/types';

interface BusWithDetails {
  id: string;
  latitude: number;
  longitude: number;
  speed: number;
  seat_status: string;
  bus_number?: string;
  driver_name?: string;
  route_id?: string;
}

interface TickerItem {
  type: 'bus' | 'prediction';
  icon: string;
  text: string;
  color: string;
  subText?: string;
  bus?: BusWithDetails;
  seatStatus?: string;
}

export function useTickerState(
  buses: BusWithDetails[],
  userLocation: { lat: number; lng: number } | null,
) {
  const [index, setIndex] = useState(0);
  const [cycle, setCycle] = useState(0);

  const items: TickerItem[] = useMemo(() => {
    if (buses.length === 0) return [];
    const result: TickerItem[] = [];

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
          color: 'text-foreground',
          subText: getSeatLabel(bus.seat_status),
          bus,
          seatStatus: bus.seat_status,
        });
        result.push({
          type: 'prediction',
          icon: '⏱️',
          text: `${bus.bus_number || 'Bus'} arriving in ${eta} min`,
          color: 'text-primary',
          bus,
        });
      } else {
        result.push({
          type: 'bus',
          icon: '🚌',
          text: `${bus.bus_number || 'Bus'} • Active`,
          color: 'text-foreground',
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
          color: 'text-destructive',
          bus,
        });
      }
    });

    return result;
  }, [buses, userLocation]);

  // Auto-cycle
  useEffect(() => {
    if (items.length === 0) return;
    const interval = setInterval(() => {
      if (items.length > 1) {
        setIndex(i => (i + 1) % items.length);
      }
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
