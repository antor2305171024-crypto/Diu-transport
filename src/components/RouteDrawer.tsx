import { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { MousePointerClick, Undo2, Trash2, Save, Loader2, Eye, RotateCcw } from 'lucide-react';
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
  const existingLineRef = useRef<L.Polyline | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [waypoints, setWaypoints] = useState<[number, number][]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generatedGeometry, setGeneratedGeometry] = useState<any>(null);
  const [appendMode, setAppendMode] = useState(true);
  const [existingGeometry, setExistingGeometry] = useState<any>(null);
  const [loadingExisting, setLoadingExisting] = useState(false);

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

  // Load existing geometry when route is selected
  const loadExistingGeometry = useCallback(async (routeId: string) => {
    if (!routeId) {
      setExistingGeometry(null);
      return;
    }
    setLoadingExisting(true);
    try {
      const { data, error } = await supabase
        .from('routes')
        .select('route_geometry')
        .eq('id', routeId)
        .single();

      if (error) {
        console.error('Existing geometry fetch error:', error);
        setExistingGeometry(null);
      } else if (data?.route_geometry) {
        const geo = data.route_geometry as any;
        if (geo?.type === 'LineString' && geo?.coordinates?.length > 0) {
          setExistingGeometry(geo);
          toast.info(`এই route এ আগে থেকে ${geo.coordinates.length} points আছে`);
        } else {
          setExistingGeometry(null);
        }
      } else {
        setExistingGeometry(null);
      }
    } catch (err) {
      console.error('Failed to load existing geometry:', err);
      setExistingGeometry(null);
    }
    setLoadingExisting(false);
  }, []);

  // Show existing geometry on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    existingLineRef.current?.remove();
    existingLineRef.current = null;

    if (existingGeometry?.coordinates?.length > 0) {
      const latlngs = existingGeometry.coordinates.map((c: number[]) => [c[1], c[0]] as [number, number]);
      const color = selectedRoute?.color || '#6366f1';
      existingLineRef.current = L.polyline(latlngs, {
        color,
        weight: 5,
        opacity: 0.4,
        dashArray: '10, 6',
      }).addTo(map);
      map.fitBounds(existingLineRef.current.getBounds(), { padding: [40, 40] });
    }
  }, [existingGeometry, selectedRoute]);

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

    waypointMarkersRef.current.forEach(m => m.remove());
    waypointMarkersRef.current = [];
    routeLineRef.current?.remove();
    routeLineRef.current = null;

    if (waypoints.length === 0 && !generatedGeometry) return;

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

    if (generatedGeometry?.coordinates) {
      const latlngs = generatedGeometry.coordinates.map((c: number[]) => [c[1], c[0]] as [number, number]);
      const color = selectedRoute?.color || '#6366f1';
      routeLineRef.current = L.polyline(latlngs, { color, weight: 4, opacity: 0.8 }).addTo(map);
      map.fitBounds(routeLineRef.current.getBounds(), { padding: [40, 40] });
    } else if (waypoints.length > 1) {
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

  // Haversine distance in meters between two [lng, lat] coords
  const distanceMeters = (a: number[], b: number[]): number => {
    const R = 6371000;
    const toRad = (d: number) => d * Math.PI / 180;
    const dLat = toRad(b[1] - a[1]);
    const dLng = toRad(b[0] - a[0]);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h = sinLat * sinLat + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * sinLng * sinLng;
    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  };

  // Smart merge: connect old path to new path at the closest junction point
  const smartMerge = (oldCoords: number[][], newCoords: number[][]): number[][] => {
    if (oldCoords.length === 0) return newCoords;
    if (newCoords.length === 0) return oldCoords;

    // Find where new path starts relative to old path
    const newStart = newCoords[0];
    let closestOldIdx = 0;
    let closestDist = Infinity;
    for (let i = 0; i < oldCoords.length; i++) {
      const d = distanceMeters(oldCoords[i], newStart);
      if (d < closestDist) {
        closestDist = d;
        closestOldIdx = i;
      }
    }

    // Also check: does new path's START overlap with old path's END?
    const newEnd = newCoords[newCoords.length - 1];
    let closestNewEndIdx = 0;
    let closestNewEndDist = Infinity;
    for (let i = 0; i < oldCoords.length; i++) {
      const d = distanceMeters(oldCoords[i], newEnd);
      if (d < closestNewEndDist) {
        closestNewEndDist = d;
        closestNewEndIdx = i;
      }
    }

    // If the new path's start is close to some point in the old path (< 200m),
    // truncate old path at that point and append new path
    if (closestDist < 200) {
      // Trim old path up to the junction, then add new path
      const trimmedOld = oldCoords.slice(0, closestOldIdx + 1);
      // Skip any new path points that overlap with old path (within 30m)
      let newStartIdx = 0;
      for (let i = 0; i < newCoords.length; i++) {
        let isNearOld = false;
        // Check against last 50 points of old path for speed
        const checkFrom = Math.max(0, trimmedOld.length - 50);
        for (let j = checkFrom; j < trimmedOld.length; j++) {
          if (distanceMeters(newCoords[i], trimmedOld[j]) < 30) {
            isNearOld = true;
            break;
          }
        }
        if (!isNearOld) {
          newStartIdx = i;
          break;
        }
        newStartIdx = i + 1;
      }
      const result = [...trimmedOld, ...newCoords.slice(newStartIdx)];
      console.log(`Smart merge: old truncated at ${closestOldIdx}/${oldCoords.length}, new starts at ${newStartIdx}/${newCoords.length}, total=${result.length}`);
      return result;
    }

    // If not overlapping, just append (extending the route)
    // Remove duplicate at junction if last old ≈ first new
    const lastOld = oldCoords[oldCoords.length - 1];
    if (distanceMeters(lastOld, newStart) < 50) {
      return [...oldCoords, ...newCoords.slice(1)];
    }
    return [...oldCoords, ...newCoords];
  };

  // Simple dedup: remove consecutive points that are < 5m apart
  const deduplicateConsecutive = (coords: number[][]): number[][] => {
    if (coords.length < 2) return coords;
    const result: number[][] = [coords[0]];
    for (let i = 1; i < coords.length; i++) {
      if (distanceMeters(coords[i], result[result.length - 1]) >= 5) {
        result.push(coords[i]);
      }
    }
    return result;
  };

  const generatePath = async () => {
    if (waypoints.length < 2) {
      toast.error('কমপক্ষে ২টি waypoint দিন');
      return;
    }

    toast.loading('OSRM থেকে road path তৈরি হচ্ছে...', { id: 'osrm' });

    try {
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
        if (allCoordinates.length > 0) {
          allCoordinates.push(...coords.slice(1));
        } else {
          allCoordinates.push(...coords);
        }

        toast.loading(`Batch ${Math.floor(i / (BATCH_SIZE - 1)) + 1}/${Math.ceil((waypoints.length - 1) / (BATCH_SIZE - 1))} প্রসেস হচ্ছে...`, { id: 'osrm' });
      }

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
      let finalGeometry = generatedGeometry;

      if (appendMode) {
        // Re-fetch fresh existing geometry right before saving
        const { data: freshData, error: fetchError } = await supabase
          .from('routes')
          .select('route_geometry')
          .eq('id', selectedRouteId)
          .single();

        if (fetchError) {
          console.error('Fetch existing geometry error:', fetchError);
          toast.error('পূর্বের geometry আনতে সমস্যা: ' + fetchError.message);
          setSaving(false);
          return;
        }

        if (freshData?.route_geometry) {
          const old = freshData.route_geometry as any;
          if (old?.type === 'LineString' && Array.isArray(old?.coordinates) && old.coordinates.length > 0) {
            const rawMerged = [...old.coordinates, ...generatedGeometry.coordinates];
            // Clean the ENTIRE merged path to remove any retracing/overlapping segments
            const cleanedMerged = removeRetracing(rawMerged);
            finalGeometry = { type: 'LineString', coordinates: cleanedMerged };
            const removed = rawMerged.length - cleanedMerged.length;
            toast.info(`পূর্বের ${old.coordinates.length} + নতুন ${generatedGeometry.coordinates.length} = ${cleanedMerged.length} points${removed > 0 ? ` (${removed} duplicate সরানো)` : ''}`);
          }
        }
      }

      console.log('Saving geometry:', {
        routeId: selectedRouteId,
        mode: appendMode ? 'append' : 'overwrite',
        totalPoints: finalGeometry.coordinates.length,
      });

      const { data, error } = await supabase
        .from('routes')
        .update({ route_geometry: finalGeometry as any })
        .eq('id', selectedRouteId)
        .select('id');

      if (error) {
        console.error('Save error:', error);
        toast.error('Save করতে সমস্যা: ' + error.message);
      } else if (!data || data.length === 0) {
        toast.error('Save করতে পারেনি — আপনি কি Admin হিসেবে login করেছেন?');
      } else {
        toast.success(`Route geometry সেভ হয়েছে! (${finalGeometry.coordinates.length} points)`);
        setWaypoints([]);
        setGeneratedGeometry(null);
        setIsDrawing(false);
        // Reload existing geometry to show updated state
        await loadExistingGeometry(selectedRouteId);
        onGeometrySaved();
      }
    } catch (err) {
      console.error('Save exception:', err);
      toast.error('Save করতে সমস্যা হয়েছে');
    }

    setSaving(false);
  };

  const resetGeometry = async () => {
    if (!selectedRouteId) return;
    if (!confirm('এই route এর সম্পূর্ণ geometry মুছে ফেলতে চান?')) return;

    const { error } = await supabase
      .from('routes')
      .update({ route_geometry: null })
      .eq('id', selectedRouteId);

    if (error) {
      toast.error('Reset করতে সমস্যা: ' + error.message);
    } else {
      toast.success('Route geometry রিসেট হয়েছে');
      setExistingGeometry(null);
      clearAll();
      onGeometrySaved();
    }
  };

  const handleRouteChange = (routeId: string) => {
    setSelectedRouteId(routeId);
    clearAll();
    loadExistingGeometry(routeId);
  };

  return (
    <div className="glass-card p-5">
      <div className="flex items-center gap-2 mb-4">
        <MousePointerClick className="w-5 h-5 text-primary" />
        <h3 className="font-bold text-foreground">ম্যাপে ক্লিক করে Route আঁকুন</h3>
      </div>

      <p className="text-xs text-muted-foreground mb-3">
        Route সিলেক্ট করুন → "Draw Mode" চালু করুন → ম্যাপে ক্লিক করে waypoints দিন → "Generate Path" দিন → Save করুন।
        {existingGeometry && <span className="text-primary font-medium"> (ড্যাশ লাইনে আগের path দেখানো হচ্ছে)</span>}
      </p>

      <div className="flex gap-2 mb-3">
        <Select value={selectedRouteId} onValueChange={handleRouteChange}>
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

      {/* Append/Overwrite toggle + Reset */}
      {selectedRouteId && (
        <div className="flex items-center justify-between mb-3 p-2 rounded-lg bg-muted/50">
          <div className="flex items-center gap-2">
            <Switch
              id="append-mode"
              checked={appendMode}
              onCheckedChange={setAppendMode}
            />
            <Label htmlFor="append-mode" className="text-xs cursor-pointer">
              {appendMode ? '📎 Append Mode (আগেরটার সাথে যুক্ত হবে)' : '🔄 Overwrite Mode (আগেরটা রিপ্লেস হবে)'}
            </Label>
          </div>
          {existingGeometry && (
            <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive" onClick={resetGeometry}>
              <RotateCcw className="w-3 h-3 mr-1" /> Reset Geometry
            </Button>
          )}
        </div>
      )}

      <div
        ref={mapContainerRef}
        className="w-full rounded-xl overflow-hidden border-2 border-border"
        style={{ height: 420, borderColor: isDrawing ? 'hsl(var(--primary))' : undefined }}
      />

      {/* Existing geometry info */}
      {existingGeometry && (
        <div className="mt-2 p-2 rounded-lg bg-muted/50 flex items-center gap-2">
          <Eye className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">
            পূর্বের সেভ করা path: <strong>{existingGeometry.coordinates.length}</strong> points (ড্যাশ লাইনে দেখানো হচ্ছে)
          </span>
        </div>
      )}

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
              Save {appendMode ? '(Append)' : '(Overwrite)'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
