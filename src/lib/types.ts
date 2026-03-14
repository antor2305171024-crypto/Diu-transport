export type AppRole = 'super_admin' | 'admin' | 'driver' | 'student';

export interface Profile {
  id: string;
  user_id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
}

export interface Bus {
  id: string;
  bus_number: string;
  capacity: number;
  is_active: boolean;
  created_at: string;
}

export interface Route {
  id: string;
  name: string;
  description: string | null;
  color: string;
  is_active: boolean;
}

export interface RouteStop {
  id: string;
  route_id: string;
  name: string;
  latitude: number;
  longitude: number;
  stop_order: number;
}

export interface DriverAssignment {
  id: string;
  driver_id: string;
  bus_id: string;
  route_id: string | null;
  is_active: boolean;
}

export interface BusLocation {
  id: string;
  bus_id: string;
  driver_id: string | null;
  latitude: number;
  longitude: number;
  speed: number;
  heading: number;
  seat_status: string;
  is_tracking: boolean;
  updated_at: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  created_by: string | null;
  is_active: boolean;
  created_at: string;
}

export const SEAT_STATUSES = [
  { value: 'empty', label: 'বাস খালি', color: 'green', icon: '🟢' },
  { value: 'half_empty', label: 'অর্ধেক খালি', color: 'green', icon: '🟢' },
  { value: '15_seats', label: '১৫ সিট খালি', color: 'yellow', icon: '🟡' },
  { value: '10_seats', label: '১০ সিট খালি', color: 'yellow', icon: '🟡' },
  { value: '5_seats', label: '৫ সিট খালি', color: 'red', icon: '🔴' },
  { value: 'standing', label: 'দাঁড়ানোর জায়গা আছে', color: 'red', icon: '🔴' },
  { value: 'standing_full', label: 'দাঁড়ানোর জায়গা প্রায় শেষ', color: 'red', icon: '🔴' },
  { value: 'full', label: 'বাস সম্পূর্ণ ভর্তি', color: 'red', icon: '🔴' },
] as const;

export function getSeatColor(status: string): 'green' | 'yellow' | 'red' {
  const found = SEAT_STATUSES.find(s => s.value === status);
  return (found?.color as 'green' | 'yellow' | 'red') || 'green';
}

export function getSeatLabel(status: string): string {
  return SEAT_STATUSES.find(s => s.value === status)?.label || 'Unknown';
}

export function calculateETA(
  busLat: number, busLng: number,
  targetLat: number, targetLng: number,
  speedKmh: number
): number {
  const R = 6371;
  const dLat = (targetLat - busLat) * Math.PI / 180;
  const dLng = (targetLng - busLng) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(busLat * Math.PI / 180) * Math.cos(targetLat * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  const distance = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const speed = speedKmh > 0 ? speedKmh : 25; // default 25 km/h
  return Math.round((distance / speed) * 60);
}

export function getDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
