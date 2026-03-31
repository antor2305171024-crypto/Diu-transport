import { useEffect, useState, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { clearRouteCache } from '@/lib/routeService';

interface RouteWithStops {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  route_geometry: any | null;
  stops: Array<{
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    stop_order: number;
  }>;
}

interface BusWithDetails {
  id: string;
  bus_id?: string;
  latitude: number;
  longitude: number;
  speed: number;
  seat_status: string;
  bus_number?: string;
  driver_name?: string;
  route_id?: string;
  capacity?: number;
  heading?: number | null;
  updated_at: string;
  is_tracking: boolean;
}

export function useBusAndRouteData() {
  const [buses, setBuses] = useState<BusWithDetails[]>([]);
  const [routesWithStops, setRoutesWithStops] = useState<RouteWithStops[]>([]);
  const [announcements, setAnnouncements] = useState<Array<{ id: string; title: string; message: string }>>([]);
  const [selectedBus, setSelectedBus] = useState<BusWithDetails | null>(null);
  const [busesLoadedOnce, setBusesLoadedOnce] = useState(false);

  const fetchBuses = async () => {
    const { data, error } = await supabase
      .from('bus_locations')
      .select('*, buses_public:bus_id(bus_number, capacity)')
      .eq('is_tracking', true);

    if (error) {
      setBusesLoadedOnce(true);
      return;
    }

    const mapped: BusWithDetails[] = (data ?? []).map((d: any) => {
      const inferredBusNumber =
        d.buses_public?.bus_number ||
        (typeof d.driver_name === 'string' && d.driver_name.trim().length > 0
          ? d.driver_name.trim()
          : `Bus-${String(d.bus_id).slice(0, 4).toUpperCase()}`);

      return {
        ...d,
        bus_number: inferredBusNumber,
        capacity: d.buses_public?.capacity,
        route_id: d.route_id,
        driver_name: d.driver_name || undefined,
      };
    });

    setBuses(mapped);
    setBusesLoadedOnce(true);

    setSelectedBus(prev => {
      if (!prev) return null;
      const updated = mapped.find(b => b.id === prev.id);
      return updated || prev;
    });
  };

  const fetchAnnouncements = async () => {
    const { data } = await supabase
      .from('announcements')
      .select('id, title, message')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(5);
    if (data) setAnnouncements(data);
  };

  const fetchRoutesWithStops = async () => {
    const { data: routesData } = await supabase.from('routes').select('*').eq('is_active', true);
    const { data: stopsData } = await supabase.from('route_stops').select('*').order('stop_order');
    if (routesData && stopsData) {
      const sorted = routesData.sort((a, b) => {
        const numA = parseInt(a.name.replace(/\D/g, '')) || 0;
        const numB = parseInt(b.name.replace(/\D/g, '')) || 0;
        return numA - numB;
      });
      const mapped: RouteWithStops[] = sorted.map((r: any) => ({
        ...r,
        stops: stopsData.filter((s: any) => s.route_id === r.id),
      }));
      setRoutesWithStops(mapped);
    }
  };

  // Initial fetch + polling + realtime
  useEffect(() => {
    fetchBuses();
    fetchAnnouncements();
    fetchRoutesWithStops();
    const interval = setInterval(fetchBuses, 5000);

    const routesChannel = supabase
      .channel('routes-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'routes' }, () => {
        clearRouteCache();
        fetchRoutesWithStops();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'route_stops' }, () => {
        clearRouteCache();
        fetchRoutesWithStops();
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(routesChannel);
    };
  }, []);

  return {
    buses,
    routesWithStops,
    announcements,
    selectedBus,
    setSelectedBus,
    busesLoadedOnce,
  };
}
