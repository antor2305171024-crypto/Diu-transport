import { useEffect, useState, useRef, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'framer-motion';
import { Bus, MapPin, Power, PowerOff, LogOut, Wifi, WifiOff, Navigation } from 'lucide-react';
import { SEAT_STATUSES, type DriverAssignment } from '@/lib/types';
import { toast } from 'sonner';

export default function DriverApp() {
  const { user, signOut } = useAuth();
  const [assignment, setAssignment] = useState<any>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [seatStatus, setSeatStatus] = useState('empty');
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (user) fetchAssignment();
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [user]);

  const fetchAssignment = async () => {
    const { data } = await supabase
      .from('driver_assignments')
      .select('*, buses:bus_id(bus_number, capacity), routes:route_id(name)')
      .eq('driver_id', user!.id)
      .eq('is_active', true)
      .maybeSingle();
    setAssignment(data);
  };

  const sendLocation = useCallback(async (lat: number, lng: number) => {
    if (!assignment) return;

    // Upsert bus location
    const { data: existing } = await supabase
      .from('bus_locations')
      .select('id')
      .eq('bus_id', assignment.bus_id)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('bus_locations')
        .update({
          latitude: lat,
          longitude: lng,
          seat_status: seatStatus,
          is_tracking: true,
          driver_id: user!.id,
          speed: 0,
        })
        .eq('id', existing.id);
    } else {
      await supabase
        .from('bus_locations')
        .insert({
          bus_id: assignment.bus_id,
          driver_id: user!.id,
          latitude: lat,
          longitude: lng,
          seat_status: seatStatus,
          is_tracking: true,
        });
    }

    // Log
    await supabase.from('tracking_logs').insert({
      bus_id: assignment.bus_id,
      driver_id: user!.id,
      latitude: lat,
      longitude: lng,
      seat_status: seatStatus,
    });

    setLastUpdate(new Date());
  }, [assignment, seatStatus, user]);

  const startTracking = async () => {
    if (!navigator.geolocation) {
      toast.error('GPS not supported on this device');
      return;
    }

    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10000,
        })
      );
      
      setCurrentLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      await sendLocation(pos.coords.latitude, pos.coords.longitude);
      setIsTracking(true);
      toast.success('Tracking started!');

      // Watch position
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          setCurrentLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        (err) => console.error('GPS error:', err),
        { enableHighAccuracy: true }
      );

      // Send every 5 seconds
      intervalRef.current = setInterval(() => {
        navigator.geolocation.getCurrentPosition(
          (pos) => sendLocation(pos.coords.latitude, pos.coords.longitude),
          () => {},
          { enableHighAccuracy: true }
        );
      }, 5000);
    } catch (err) {
      toast.error('GPS permission denied. Please enable location access.');
    }
  };

  const stopTracking = async () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    
    if (assignment) {
      await supabase
        .from('bus_locations')
        .update({ is_tracking: false })
        .eq('bus_id', assignment.bus_id);
    }
    
    setIsTracking(false);
  };

  const updateSeatStatus = async (status: string) => {
    setSeatStatus(status);
    if (isTracking && currentLocation) {
      await sendLocation(currentLocation.lat, currentLocation.lng);
    }
    toast.success('Seat status updated');
  };

  const seatColorClass = (status: string) => {
    const found = SEAT_STATUSES.find(s => s.value === status);
    if (!found) return '';
    return found.color === 'green' ? 'seat-green border' :
           found.color === 'yellow' ? 'seat-yellow border' : 'seat-red border';
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="gradient-primary p-6 pb-16 rounded-b-3xl">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-foreground/20 backdrop-blur-sm flex items-center justify-center">
              <Bus className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="font-bold text-primary-foreground">UniTrack Driver</h1>
              <p className="text-xs text-primary-foreground/70">
                {assignment?.buses?.bus_number || 'No bus assigned'}
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="text-primary-foreground hover:bg-primary-foreground/10 rounded-xl"
            onClick={signOut}
          >
            <LogOut className="w-5 h-5" />
          </Button>
        </div>

        {/* Status */}
        <div className="flex items-center gap-3">
          {isTracking ? (
            <Wifi className="w-5 h-5 text-primary-foreground animate-pulse" />
          ) : (
            <WifiOff className="w-5 h-5 text-primary-foreground/50" />
          )}
          <span className="text-primary-foreground/90 text-sm">
            {isTracking ? 'Tracking Active' : 'Not Tracking'}
          </span>
          {lastUpdate && (
            <span className="text-primary-foreground/50 text-xs ml-auto">
              Last: {lastUpdate.toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {/* Main content */}
      <div className="px-4 -mt-10 space-y-4 pb-8">
        {/* Track button card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card p-6"
        >
          {!assignment ? (
            <div className="text-center py-8">
              <Bus className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="font-semibold text-foreground">No Bus Assigned</p>
              <p className="text-sm text-muted-foreground">Contact admin to assign you a bus</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-4 mb-6">
                <div className="w-14 h-14 rounded-2xl gradient-primary flex items-center justify-center">
                  <Bus className="w-7 h-7 text-primary-foreground" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-foreground">{assignment.buses?.bus_number}</h2>
                  <p className="text-sm text-muted-foreground">
                    {assignment.routes?.name || 'No route'} • {assignment.buses?.capacity} seats
                  </p>
                </div>
              </div>

              {currentLocation && (
                <div className="flex items-center gap-2 mb-4 px-3 py-2 bg-muted rounded-xl">
                  <Navigation className="w-4 h-4 text-primary" />
                  <span className="text-xs text-muted-foreground font-mono">
                    {currentLocation.lat.toFixed(5)}, {currentLocation.lng.toFixed(5)}
                  </span>
                </div>
              )}

              <Button
                onClick={isTracking ? stopTracking : startTracking}
                className={`w-full h-14 rounded-2xl text-lg font-bold ${
                  isTracking
                    ? 'gradient-danger text-primary-foreground'
                    : 'gradient-success text-primary-foreground'
                } hover:opacity-90 transition-opacity`}
              >
                {isTracking ? (
                  <>
                    <PowerOff className="w-6 h-6 mr-2" />
                    Stop Tracking
                  </>
                ) : (
                  <>
                    <Power className="w-6 h-6 mr-2" />
                    Start Tracking
                  </>
                )}
              </Button>
            </>
          )}
        </motion.div>

        {/* Seat status */}
        {assignment && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="glass-card p-6"
          >
            <h3 className="font-bold text-foreground mb-4">Seat Availability</h3>
            <div className="grid grid-cols-2 gap-3">
              {SEAT_STATUSES.map((status) => (
                <button
                  key={status.value}
                  onClick={() => updateSeatStatus(status.value)}
                  className={`p-4 rounded-2xl text-left transition-all ${
                    seatStatus === status.value
                      ? `${seatColorClass(status.value)} ring-2 ring-offset-2 ring-primary scale-[1.02]`
                      : 'bg-muted hover:bg-muted/80'
                  }`}
                >
                  <span className="text-lg mb-1 block">{status.icon}</span>
                  <span className={`text-sm font-semibold ${
                    seatStatus === status.value ? '' : 'text-foreground'
                  }`}>
                    {status.label}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}
