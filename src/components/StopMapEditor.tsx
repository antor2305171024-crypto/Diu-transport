import { useEffect, useRef, useState, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Save, RotateCcw, Plus } from 'lucide-react';
import type { Route as RouteType, RouteStop } from '@/lib/types';
import { MAPBOX_TOKEN, MAPBOX_STYLE, fetchRoadRoute } from '@/lib/routeService';

interface Props {
  routes: RouteType[];
  stops: RouteStop[];
  onStopsUpdated: () => void;
}

export default function StopMapEditor({ routes, stops, onStopsUpdated }: Props) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const midpointMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [filterRouteId, setFilterRouteId] = useState<string>('all');
  const [pendingChanges, setPendingChanges] = useState<Map<string, { lat: number; lng: number }>>(new Map());
  const [saving, setSaving] = useState(false);
  const [selectedStop, setSelectedStop] = useState<RouteStop | null>(null);
  const [editName, setEditName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const prevFilterRef = useRef<string>(filterRouteId);
  const routeLinesRef = useRef<string[]>([]);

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

  // Clear all map overlays
  const clearOverlays = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    // Remove stop markers
    markersRef.current.forEach(m => m.remove());
    markersRef.current.clear();

    // Remove midpoint markers
    midpointMarkersRef.current.forEach(m => m.remove());
    midpointMarkersRef.current = [];

    // Remove route line layers/sources
    routeLinesRef.current.forEach(id => {
      try {
        if (map.getLayer(id + '-bg')) map.removeLayer(id + '-bg');
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(id)) map.removeSource(id);
      } catch (e) { /* ignore */ }
    });
    routeLinesRef.current = [];
  }, []);

  // Get effective stop position (pending or original)
  const getStopPos = useCallback((stop: RouteStop) => {
    const pending = pendingChanges.get(stop.id);
    return {
      lat: pending?.lat ?? stop.latitude,
      lng: pending?.lng ?? stop.longitude,
    };
  }, [pendingChanges]);

  // Fetch OSRM road path for a set of stops
  const fetchRoutePath = useCallback(async (routeStops: RouteStop[]): Promise<[number, number][] | null> => {
    const sorted = [...routeStops].sort((a, b) => a.stop_order - b.stop_order);
    if (sorted.length < 2) return null;

    const waypoints = sorted.map(s => {
      const pos = getStopPos(s);
      return { latitude: pos.lat, longitude: pos.lng };
    });

    return await fetchRoadRoute(waypoints);
  }, [getStopPos]);

  // Add midpoint markers between consecutive stops
  const addMidpointMarkers = useCallback((routeStops: RouteStop[], routeId: string) => {
    const map = mapRef.current;
    if (!map) return;

    const sorted = [...routeStops].sort((a, b) => a.stop_order - b.stop_order);

    for (let i = 0; i < sorted.length - 1; i++) {
      const stopA = sorted[i];
      const stopB = sorted[i + 1];
      const posA = getStopPos(stopA);
      const posB = getStopPos(stopB);

      const midLat = (posA.lat + posB.lat) / 2;
      const midLng = (posA.lng + posB.lng) / 2;

      const el = document.createElement('div');
      el.style.cssText = `
        width: 18px; height: 18px; border-radius: 50%;
        background: rgba(99,102,241,0.3); border: 2px dashed rgba(99,102,241,0.7);
        cursor: pointer; display: flex; align-items: center; justify-content: center;
        transition: all 0.2s;
      `;
      el.innerHTML = '<span style="color:rgba(99,102,241,0.8);font-size:12px;font-weight:bold;">+</span>';
      el.title = 'Drag to add a new stop here';

      el.addEventListener('mouseenter', () => {
        el.style.background = 'rgba(99,102,241,0.6)';
        el.style.width = '22px';
        el.style.height = '22px';
      });
      el.addEventListener('mouseleave', () => {
        el.style.background = 'rgba(99,102,241,0.3)';
        el.style.width = '18px';
        el.style.height = '18px';
      });

      const marker = new mapboxgl.Marker({ element: el, draggable: true, anchor: 'center' })
        .setLngLat([midLng, midLat])
        .addTo(map);

      const insertAfterOrder = stopA.stop_order;
      marker.on('dragend', () => {
        const lngLat = marker.getLngLat();
        handleInsertStop(routeId, insertAfterOrder, lngLat.lat, lngLat.lng);
      });

      midpointMarkersRef.current.push(marker);
    }
  }, [getStopPos]);

  // Insert a new stop between existing ones
  const handleInsertStop = async (routeId: string, afterOrder: number, lat: number, lng: number) => {
    const routeStops = stops.filter(s => s.route_id === routeId);
    const newOrder = afterOrder + 1;

    // Shift all stops with order >= newOrder
    const toShift = routeStops.filter(s => s.stop_order >= newOrder).sort((a, b) => b.stop_order - a.stop_order);
    for (const s of toShift) {
      await supabase.from('route_stops').update({ stop_order: s.stop_order + 1 }).eq('id', s.id);
    }

    // Insert new stop
    const { error } = await supabase.from('route_stops').insert({
      route_id: routeId,
      name: `Stop ${newOrder}`,
      latitude: lat,
      longitude: lng,
      stop_order: newOrder,
    });

    if (error) {
      toast.error('Failed to add stop: ' + error.message);
    } else {
      toast.success(`New stop added at position #${newOrder}. You can rename it in the stops list.`);
      onStopsUpdated();
    }
  };

  // Draw route lines and markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    // Skip rebuilding if user is editing a stop name in a popup
    if (editingPopupRef.current) return;

    clearOverlays();

    // Group stops by route
    const routeGroups = new Map<string, RouteStop[]>();
    filteredStops.forEach(stop => {
      const group = routeGroups.get(stop.route_id) || [];
      group.push(stop);
      routeGroups.set(stop.route_id, group);
    });

    // Draw road-snapped polylines per route
    const drawRoutes = async () => {
      for (const [routeId, routeStops] of routeGroups) {
        const color = getRouteColor(routeId);
        const sorted = [...routeStops].sort((a, b) => a.stop_order - b.stop_order);

        if (sorted.length < 2) continue;

        // Fetch OSRM road-snapped path
        const roadPath = await fetchRoutePath(sorted);
        const coordinates: [number, number][] = roadPath && roadPath.length > 1
          ? roadPath
          : sorted.map(s => {
              const pos = getStopPos(s);
              return [pos.lng, pos.lat] as [number, number];
            });

        const sourceId = `stop-route-${routeId}`;
        routeLinesRef.current.push(sourceId);

        try {
          // Background line (white border for contrast)
          map.addSource(sourceId, {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates },
            },
          });

          // White border layer
          map.addLayer({
            id: sourceId + '-bg',
            type: 'line',
            source: sourceId,
            paint: {
              'line-color': '#ffffff',
              'line-width': 7,
              'line-opacity': 0.9,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });

          // Colored foreground layer
          map.addLayer({
            id: sourceId,
            type: 'line',
            source: sourceId,
            paint: {
              'line-color': color,
              'line-width': 4,
              'line-opacity': 0.85,
            },
            layout: { 'line-cap': 'round', 'line-join': 'round' },
          });
        } catch (e) {
          console.warn('[StopMapEditor] Failed to add route line:', e);
        }

        // Add midpoint markers for this route
        addMidpointMarkers(sorted, routeId);
      }
    };

    drawRoutes();

    // Add stop markers
    filteredStops.forEach(stop => {
      const pos = getStopPos(stop);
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
        .setLngLat([pos.lng, pos.lat])
        .addTo(map);

      const popupId = `stop-name-input-${stop.id}`;
      const popup = new mapboxgl.Popup({ offset: 15, maxWidth: '260px', closeOnClick: false, focusAfterOpen: false })
        .setHTML(`
          <div style="font-family:system-ui;min-width:200px;" class="stop-popup-container">
            <div style="display:flex;align-items:center;gap:4px;margin-bottom:6px;">
              <input id="${popupId}" type="text" value="${stop.name.replace(/"/g, '&quot;')}" 
                style="flex:1;font-size:13px;font-weight:600;border:1.5px solid #e2e8f0;border-radius:8px;padding:5px 8px;outline:none;background:#f8fafc;width:100%;min-width:0;"
              />
            </div>
            <button id="${popupId}-save" style="background:#6366f1;color:white;border:none;border-radius:6px;padding:5px 12px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;width:100%;margin-bottom:6px;">
              ✓ Save Name
            </button>
            <span style="font-size:11px;color:#666;">${routeName}</span><br/>
            <span style="font-size:10px;color:#999;">Stop #${stop.stop_order}</span><br/>
            <span style="font-size:10px;color:#666;">📍 ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}</span>
            ${hasChange ? '<br/><span style="font-size:10px;color:#f59e0b;font-weight:600;">⚠ Unsaved change</span>' : ''}
          </div>
        `);

      popup.on('open', () => {
        editingPopupRef.current = true;
        setTimeout(() => {
          const input = document.getElementById(popupId) as HTMLInputElement;
          const saveBtn = document.getElementById(`${popupId}-save`);
          if (!input || !saveBtn) return;

          // Prevent map interactions when typing
          input.addEventListener('mousedown', (e) => e.stopPropagation());
          input.addEventListener('touchstart', (e) => e.stopPropagation());
          input.addEventListener('focus', () => { input.style.borderColor = '#6366f1'; });
          input.addEventListener('blur', () => { input.style.borderColor = '#e2e8f0'; });

          const doSave = async () => {
            const newName = input.value.trim();
            if (!newName || newName === stop.name) return;
            saveBtn.textContent = 'Saving...';
            const { error } = await supabase.from('route_stops').update({ name: newName }).eq('id', stop.id);
            if (error) { toast.error('Failed to rename: ' + error.message); saveBtn.textContent = '✓ Save Name'; }
            else { toast.success(`Renamed to "${newName}"`); saveBtn.textContent = '✓ Saved!'; }
          };

          saveBtn.addEventListener('click', doSave);
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSave(); });
        }, 100);
      });

      popup.on('close', () => {
        editingPopupRef.current = false;
      });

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

    // Fit bounds only on filter change
    const filterChanged = prevFilterRef.current !== filterRouteId;
    prevFilterRef.current = filterRouteId;

    if (filterChanged && filteredStops.length > 0) {
      const bounds = new mapboxgl.LngLatBounds();
      filteredStops.forEach(s => {
        const pos = getStopPos(s);
        bounds.extend([pos.lng, pos.lat]);
      });
      map.fitBounds(bounds, { padding: 40, maxZoom: 14 });
    }
  }, [filteredStops, routes, pendingChanges, mapLoaded, filterRouteId, clearOverlays, getStopPos, fetchRoutePath, addMidpointMarkers]);

  const saveChanges = async () => {
    if (pendingChanges.size === 0) return;
    setSaving(true);

    let errors = 0;
    const affectedRouteIds = new Set<string>();

    for (const [stopId, pos] of pendingChanges) {
      const stop = stops.find(s => s.id === stopId);
      if (stop) affectedRouteIds.add(stop.route_id);
      const { error } = await supabase
        .from('route_stops')
        .update({ latitude: pos.lat, longitude: pos.lng })
        .eq('id', stopId);
      if (error) errors++;
    }

    // Update route_geometry for affected routes using current stop positions
    for (const routeId of affectedRouteIds) {
      const routeStops = stops.filter(s => s.route_id === routeId);
      const sorted = [...routeStops].sort((a, b) => a.stop_order - b.stop_order);
      const coordinates = sorted.map(s => {
        const pending = pendingChanges.get(s.id);
        return [pending?.lng ?? s.longitude, pending?.lat ?? s.latitude];
      });

      // Try OSRM road-snapping first
      const waypoints = sorted.map(s => {
        const pending = pendingChanges.get(s.id);
        return { latitude: pending?.lat ?? s.latitude, longitude: pending?.lng ?? s.longitude };
      });
      const roadPath = await fetchRoadRoute(waypoints);
      const finalCoords = roadPath && roadPath.length > 1 ? roadPath : coordinates;

      const geometry = {
        type: 'LineString',
        coordinates: finalCoords,
      };

      const { error } = await supabase
        .from('routes')
        .update({ route_geometry: geometry })
        .eq('id', routeId);
      if (error) {
        console.warn('[StopMapEditor] Failed to update route geometry:', error);
      }
    }

    setSaving(false);
    if (errors > 0) {
      toast.error(`${errors} stop(s) failed to update`);
    } else {
      toast.success(`${pendingChanges.size} stop(s) updated & route path synced`);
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
        <div>
          <h3 className="font-bold text-foreground">Drag Stops to Adjust Positions</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Drag <span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-dashed border-primary/70 bg-primary/30 align-middle mx-0.5" /> midpoints to add new stops
          </p>
        </div>
        {pendingChanges.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-warning font-medium">{pendingChanges.size} unsaved</span>
            <Button variant="outline" size="sm" className="rounded-xl h-8" onClick={resetChanges}>
              <RotateCcw className="w-3.5 h-3.5 mr-1" /> Reset
            </Button>
            <Button size="sm" className="gradient-primary text-primary-foreground rounded-xl h-8" onClick={saveChanges} disabled={saving}>
              <Save className="w-3.5 h-3.5 mr-1" /> {saving ? 'Saving...' : 'Save'}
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
        style={{ height: 450 }}
      />

      <p className="text-xs text-muted-foreground mt-2">
        🖱️ Drag stop markers to adjust, drag <Plus className="w-3 h-3 inline" /> midpoints to add new stops. Roads are snapped via OSRM.
      </p>
    </div>
  );
}
