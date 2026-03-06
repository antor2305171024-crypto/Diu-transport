import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { MousePointerClick, Undo2, Trash2, Save, Loader2 } from 'lucide-react';
import type { Route as RouteType } from '@/lib/types';

interface Props {
  routes: RouteType[];
  onGeometrySaved: () => void;
}

export default function RouteDrawer({ routes, onGeometrySaved }: Props) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const waypointMarkersRef = useRef<L.Marker[]>([]);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [waypoints, setWaypoints] = useState<[number, number][]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generatedGeometry, setGeneratedGeometry] = useState<any>(null);

  const selectedRoute = routes.find(r => r.id === selectedRouteId);

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [23.8103, 90.4125],
      zoom: 12,
      zoomControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // Handle map clicks when drawing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const onClick = (e: L.LeafletMouseEvent) => {
      if (!isDrawing) return;
      setWaypoints(prev => [...prev, [e.latlng.lat, e.latlng.lng]]);
    };

    map.on('click', onClick);
    if (isDrawing) {
      map.getContainer().style.cursor = 'crosshair';
    } else {
      map.getContainer().style.cursor = '';
    }

    return () => {
      map.off('click', onClick);
      map.getContainer().style.cursor = '';
    };
  }, [isDrawing]);

  // Render waypoint markers and connecting line
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Clear old
    waypointMarkersRef.current.forEach(m => m.remove());
    waypointMarkersRef.current = [];
    routeLineRef.current?.remove();
    routeLineRef.current = null;

    if (waypoints.length === 0 && !generatedGeometry) return;

    // Draw waypoint markers
    waypoints.forEach((wp, i) => {
      const icon = L.divIcon({
        className: 'route-drawer-marker',
        html: `
          <div style="width:24px;height:24px;border-radius:50%;background:hsl(var(--primary));border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;cursor:pointer;">
            <span style="color:white;font-size:10px;font-weight:700;">${i + 1}</span>
          </div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      const marker = L.marker(wp, { icon }).addTo(map);
      marker.bindPopup(`Waypoint ${i + 1}<br/>${wp[0].toFixed(5)}, ${wp[1].toFixed(5)}`);
      waypointMarkersRef.current.push(marker);
    });

    // Draw generated road-following path if available
    if (generatedGeometry?.coordinates) {
      const latlngs = generatedGeometry.coordinates.map((c: number[]) => [c[1], c[0]] as [number, number]);
      const color = (selectedRoute as any)?.color || '#6366f1';
      routeLineRef.current = L.polyline(latlngs, { color, weight: 4, opacity: 0.8 }).addTo(map);
      map.fitBounds(routeLineRef.current.getBounds(), { padding: [40, 40] });
    } else if (waypoints.length > 1) {
      // Draw straight dashed line between waypoints as preview
      routeLineRef.current = L.polyline(waypoints, {
        color: '#94a3b8',
        weight: 2,
        opacity: 0.6,
        dashArray: '6, 8',
      }).addTo(map);
    }
  }, [waypoints, generatedGeometry, selectedRoute]);

  const undoLastWaypoint = () => {
    setWaypoints(prev => prev.slice(0, -1));
    setGeneratedGeometry(null);
  };

  const clearAll = () => {
    setWaypoints([]);
    setGeneratedGeometry(null);
  };

  // Remove U-turn/retracing segments from OSRM output
  const removeRetracing = (coords: number[][]): number[][] => {
    if (coords.length < 3) return coords;
    
    const cleaned: number[][] = [coords[0]];
    const visited = new Set<string>();
    visited.add(`${coords[0][0].toFixed(5)},${coords[0][1].toFixed(5)}`);
    
    for (let i = 1; i < coords.length; i++) {
      const key = `${coords[i][0].toFixed(5)},${coords[i][1].toFixed(5)}`;
      
      if (visited.has(key)) {
        // We've been here before — this is a U-turn/retrace
        // Skip all coordinates until we pass this point again or reach end
        // Find the LAST occurrence of this coordinate and jump to it
        let lastIdx = i;
        for (let j = coords.length - 1; j > i; j--) {
          const jKey = `${coords[j][0].toFixed(5)},${coords[j][1].toFixed(5)}`;
          if (jKey === key) { lastIdx = j; break; }
        }
        if (lastIdx > i) {
          i = lastIdx; // Skip the retracing segment
        }
        continue;
      }
      
      visited.add(key);
      cleaned.push(coords[i]);
    }
    
    return cleaned;
  };

  const generatePath = async () => {
    if (waypoints.length < 2) {
      toast.error('কমপক্ষে ২টি waypoint দিন');
      return;
    }

    toast.loading('OSRM থেকে road path তৈরি হচ্ছে...', { id: 'osrm' });

    try {
      // OSRM has a ~100 waypoint limit per request, so we batch
      const BATCH_SIZE = 80;
      const allCoordinates: number[][] = [];

      for (let i = 0; i < waypoints.length - 1; i += BATCH_SIZE - 1) {
        const batch = waypoints.slice(i, Math.min(i + BATCH_SIZE, waypoints.length));
        if (batch.length < 2) break;

        const coordString = batch.map(wp => `${wp[1]},${wp[0]}`).join(';');
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson`;
        const response = await fetch(osrmUrl);
        const data = await response.json();

        if (data.code !== 'Ok' || !data.routes?.[0]) {
          toast.error(`Batch ${Math.floor(i / (BATCH_SIZE - 1)) + 1} এ OSRM route তৈরি করতে পারেনি`, { id: 'osrm' });
          return;
        }

        const coords = data.routes[0].geometry.coordinates;
        // Skip first point of subsequent batches to avoid duplicates
        if (allCoordinates.length > 0) {
          allCoordinates.push(...coords.slice(1));
        } else {
          allCoordinates.push(...coords);
        }

        toast.loading(`Batch ${Math.floor(i / (BATCH_SIZE - 1)) + 1}/${Math.ceil((waypoints.length - 1) / (BATCH_SIZE - 1))} প্রসেস হচ্ছে...`, { id: 'osrm' });
      }

      // Clean up U-turn/retracing artifacts from OSRM
      const cleanedCoordinates = removeRetracing(allCoordinates);
      const mergedGeometry = { type: 'LineString', coordinates: cleanedCoordinates };
      setGeneratedGeometry(mergedGeometry);
      
      const removed = allCoordinates.length - cleanedCoordinates.length;
      toast.success(
        `${cleanedCoordinates.length} points এর road path তৈরি হয়েছে!${removed > 0 ? ` (${removed} duplicate points সরানো হয়েছে)` : ''}`,
        { id: 'osrm' }
      );
    } catch (err) {
      toast.error('Road path তৈরিতে সমস্যা', { id: 'osrm' });
    }
  };

  const saveGeometry = async () => {
    if (!selectedRouteId || !generatedGeometry) return;
    setSaving(true);

    try {
      // Fetch existing geometry to merge/append
      const { data: existing } = await supabase
        .from('routes')
        .select('route_geometry')
        .eq('id', selectedRouteId)
        .single();

      let finalGeometry = generatedGeometry;

      if (existing?.route_geometry) {
        const old = existing.route_geometry as any;
        if (old?.type === 'LineString' && old?.coordinates?.length > 0) {
          // Append new coordinates to existing ones
          const merged = [...old.coordinates, ...generatedGeometry.coordinates];
          finalGeometry = { type: 'LineString', coordinates: merged };
          toast.info(`পূর্বের ${old.coordinates.length} + নতুন ${generatedGeometry.coordinates.length} = ${merged.length} points মার্জ হয়েছে`);
        }
      }

      const { data, error } = await supabase
        .from('routes')
        .update({ route_geometry: finalGeometry })
        .eq('id', selectedRouteId)
        .select('id, route_geometry');

      if (error) {
        toast.error('Save করতে সমস্যা: ' + error.message);
      } else if (!data || data.length === 0) {
        toast.error('Save করতে পারেনি — আপনি কি Admin হিসেবে login করেছেন?');
      } else {
        toast.success('Route geometry সেভ হয়েছে!');
        setWaypoints([]);
        setGeneratedGeometry(null);
        setIsDrawing(false);
        onGeometrySaved();
      }
    } catch (err) {
      toast.error('Save করতে সমস্যা হয়েছে');
    }

    setSaving(false);
  };

  return (
    <div className="glass-card p-5">
      <div className="flex items-center gap-2 mb-4">
        <MousePointerClick className="w-5 h-5 text-primary" />
        <h3 className="font-bold text-foreground">ম্যাপে ক্লিক করে Route আঁকুন</h3>
      </div>

      <p className="text-xs text-muted-foreground mb-3">
        Route সিলেক্ট করুন → "Draw Mode" চালু করুন → ম্যাপে ক্লিক করে waypoints দিন → "Generate Path" দিন → Save করুন।
      </p>

      <div className="flex gap-2 mb-3">
        <Select value={selectedRouteId} onValueChange={v => { setSelectedRouteId(v); clearAll(); }}>
          <SelectTrigger className="rounded-xl flex-1">
            <SelectValue placeholder="Route সিলেক্ট করুন" />
          </SelectTrigger>
          <SelectContent>
            {routes.map(r => (
              <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          variant={isDrawing ? 'default' : 'outline'}
          size="sm"
          className={`rounded-xl ${isDrawing ? 'gradient-primary text-primary-foreground' : ''}`}
          onClick={() => setIsDrawing(!isDrawing)}
          disabled={!selectedRouteId}
        >
          <MousePointerClick className="w-4 h-4 mr-1" />
          {isDrawing ? 'Drawing ON' : 'Draw Mode'}
        </Button>
      </div>

      <div
        ref={mapContainerRef}
        className="w-full rounded-xl overflow-hidden border-2 border-border"
        style={{ height: 420, borderColor: isDrawing ? 'hsl(var(--primary))' : undefined }}
      />

      {/* Controls */}
      <div className="flex items-center justify-between mt-3">
        <span className="text-xs text-muted-foreground">
          {waypoints.length} waypoint{waypoints.length !== 1 ? 's' : ''} selected
          {isDrawing && <span className="text-primary font-medium ml-2">🎯 ম্যাপে ক্লিক করুন</span>}
        </span>

        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="rounded-xl h-8" onClick={undoLastWaypoint} disabled={waypoints.length === 0}>
            <Undo2 className="w-3.5 h-3.5 mr-1" /> Undo
          </Button>
          <Button variant="outline" size="sm" className="rounded-xl h-8 text-destructive" onClick={clearAll} disabled={waypoints.length === 0}>
            <Trash2 className="w-3.5 h-3.5 mr-1" /> Clear
          </Button>
          {!generatedGeometry ? (
            <Button size="sm" className="rounded-xl h-8 gradient-primary text-primary-foreground" onClick={generatePath} disabled={waypoints.length < 2}>
              🛣️ Generate Path
            </Button>
          ) : (
            <Button size="sm" className="rounded-xl h-8 gradient-primary text-primary-foreground" onClick={saveGeometry} disabled={saving}>
              {saving ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1" />}
              Save
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
