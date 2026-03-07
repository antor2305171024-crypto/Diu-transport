import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Save, RotateCcw } from 'lucide-react';
import type { Route as RouteType, RouteStop } from '@/lib/types';
import { MAPBOX_TOKEN, MAPBOX_STYLE } from '@/lib/routeService';

interface Props {
  routes: RouteType[];
  stops: RouteStop[];
  onStopsUpdated: () => void;
}

export default function StopMapEditor({ routes, stops, onStopsUpdated }: Props) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const [mapLoaded, setMapLoaded] = useState(false);
  const [filterRouteId, setFilterRouteId] = useState<string>('all');
  const [pendingChanges, setPendingChanges] = useState<Map<string, { lat: number; lng: number }>>(new Map());

  const filteredStops = filterRouteId === 'all'
    ? stops
    : stops.filter(s => s.route_id === filterRouteId);

  const getRouteColor = (routeId: string) => {
    const route = routes.find(r => r.id === routeId);
    return (route as any)?.color || '#6366f1';
  };

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    mapboxgl.accessToken = MAPBOX_TOKEN;
    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: MAPBOX_STYLE,
      center: [90.4125, 23.8103],
      zoom: 12,
    });
    map.addControl(new mapboxgl.NavigationControl(), 'top-right');
    map.on('load', () => setMapLoaded(true));
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  const prevFilterRef = useRef<string>(filterRouteId);

  // Update markers and polylines when filter or stops change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    // Clear old markers
    markersRef.current.forEach(m => m.remove());
    markersRef.current.clear();

    // Clear old route polylines
    const existingSources = (map.getStyle()?.sources || {});
    Object.keys(existingSources).forEach(id => {
      if (id.startsWith('stop-route-')) {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(id)) map.removeSource(id);
      }
    });

    if (filteredStops.length === 0) return;

    // Group stops by route for polylines
    const routeGroups = new Map<string, RouteStop[]>();
    filteredStops.forEach(stop => {
      const group = routeGroups.get(stop.route_id) || [];
      group.push(stop);
      routeGroups.set(stop.route_id, group);
    });

    // Draw polylines per route
    routeGroups.forEach((routeStops, routeId) => {
      const color = getRouteColor(routeId);
      const sorted = [...routeStops].sort((a, b) => a.stop_order - b.stop_order);
      if (sorted.length > 1) {
        const coordinates = sorted.map(s => {
          const pending = pendingChanges.get(s.id);
          return pending ? [pending.lng, pending.lat] : [s.longitude, s.latitude];
        }) as [number, number][];

        const sourceId = `stop-route-${routeId}`;
        if (!map.getSource(sourceId)) {
          map.addSource(sourceId, {
            type: 'geojson',
            data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } },
          });
          map.addLayer({
            id: sourceId,
            type: 'line',
            source: sourceId,
            paint: { 'line-color': color, 'line-width': 3, 'line-opacity': 0.6, 'line-dasharray': [2, 1.5] },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        }
      }
    });

    // Add draggable markers
    filteredStops.forEach(stop => {
      const pending = pendingChanges.get(stop.id);
      const lat = pending?.lat ?? stop.latitude;
      const lng = pending?.lng ?? stop.longitude;
      const color = getRouteColor(stop.route_id);
      const routeName = routes.find(r => r.id === stop.route_id)?.name || '';
      const hasChange = pendingChanges.has(stop.id);

      const el = document.createElement('div');
      el.innerHTML = `
        <div style="position:relative;cursor:grab;">
          <div style="width:28px;height:28px;border-radius:50%;background:${color};border:3px solid ${hasChange ? '#f59e0b' : 'white'};box-shadow:0 2px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;">
            <span style="color:white;font-size:10px;font-weight:700;">${stop.stop_order}</span>
          </div>
        </div>
      `;

      const marker = new mapboxgl.Marker({ element: el, draggable: true, anchor: 'center' })
        .setLngLat([lng, lat])
        .addTo(map);

      const popup = new mapboxgl.Popup({ offset: 15 }).setHTML(`
        <div style="font-family:system-ui;min-width:160px;">
          <strong style="font-size:13px;">${stop.name}</strong><br/>
          <span style="font-size:11px;color:#666;">${routeName}</span><br/>
          <span style="font-size:10px;color:#999;">Stop #${stop.stop_order}</span><br/>
          <span style="font-size:10px;color:#666;">📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}</span>
          ${hasChange ? '<br/><span style="font-size:10px;color:#f59e0b;font-weight:600;">⚠ Unsaved change</span>' : ''}
        </div>
      `);
      marker.setPopup(popup);

      marker.on('dragend', () => {
        const lngLat = marker.getLngLat();
        setPendingChanges(prev => {
          const next = new Map(prev);
          next.set(stop.id, { lat: lngLat.lat, lng: lngLat.lng });
          return next;
        });
      });

      markersRef.current.set(stop.id, marker);
    });

    // Fit bounds only on initial load or filter change (not on drag)
    const filterChanged = prevFilterRef.current !== filterRouteId;
    prevFilterRef.current = filterRouteId;

    if (filterChanged && filteredStops.length > 0) {
      const bounds = new mapboxgl.LngLatBounds();
      filteredStops.forEach(s => {
        const p = pendingChanges.get(s.id);
        bounds.extend([p?.lng ?? s.longitude, p?.lat ?? s.latitude]);
      });
      map.fitBounds(bounds, { padding: 40, maxZoom: 14 });
    }
  }, [filteredStops, routes, pendingChanges, mapLoaded, filterRouteId]);

  const saveChanges = async () => {
    if (pendingChanges.size === 0) return;

    let errors = 0;
    for (const [stopId, pos] of pendingChanges) {
      const { error } = await supabase
        .from('route_stops')
        .update({ latitude: pos.lat, longitude: pos.lng })
        .eq('id', stopId);
      if (error) errors++;
    }

    if (errors > 0) {
      toast.error(`${errors} stop(s) failed to update`);
    } else {
      toast.success(`${pendingChanges.size} stop(s) updated`);
      setPendingChanges(new Map());
      onStopsUpdated();
    }
  };

  const resetChanges = () => {
    setPendingChanges(new Map());
  };

  return (
    <div className="glass-card p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-foreground">Drag Stops to Adjust Positions</h3>
        {pendingChanges.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-warning font-medium">{pendingChanges.size} unsaved</span>
            <Button variant="outline" size="sm" className="rounded-xl h-8" onClick={resetChanges}>
              <RotateCcw className="w-3.5 h-3.5 mr-1" /> Reset
            </Button>
            <Button size="sm" className="gradient-primary text-primary-foreground rounded-xl h-8" onClick={saveChanges}>
              <Save className="w-3.5 h-3.5 mr-1" /> Save
            </Button>
          </div>
        )}
      </div>

      <Select value={filterRouteId} onValueChange={setFilterRouteId}>
        <SelectTrigger className="rounded-xl mb-3">
          <SelectValue placeholder="Filter by route" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Routes</SelectItem>
          {routes.map(r => (
            <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div
        ref={mapContainerRef}
        className="w-full rounded-xl overflow-hidden border border-border"
        style={{ height: 400 }}
      />

      <p className="text-xs text-muted-foreground mt-2">
        🖱️ Drag any stop marker to adjust its position, then click Save.
      </p>
    </div>
  );
}
