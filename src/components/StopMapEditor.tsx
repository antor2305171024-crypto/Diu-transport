import { useEffect, useRef, useState, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Save, RotateCcw, Plus, MapPin, Trash2, MousePointerClick, Pencil, Undo2, Loader2, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import type { Route as RouteType, RouteStop } from '@/lib/types';
import { MAPBOX_TOKEN, MAPBOX_STYLE, fetchRoadRoute, clearRouteCache } from '@/lib/routeService';

interface SearchResult {
  id: string;
  place_name: string;
  text: string;
  center: [number, number]; // [lng, lat]
}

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
  const [pendingChanges, setPendingChanges] = useState<Map<string, { lat: number; lng: number; autoName?: string }>>(new Map());
  const [saving, setSaving] = useState(false);
  const [selectedStop, setSelectedStop] = useState<RouteStop | null>(null);
  const [editName, setEditName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const prevFilterRef = useRef<string>(filterRouteId);
  const routeLinesRef = useRef<string[]>([]);

  // Drawing mode state
  const [isDrawing, setIsDrawing] = useState(false);
  const [isFreehand, setIsFreehand] = useState(false);
  const isFreehandRef = useRef(false);
  const isDrawingFreehandRef = useRef(false);
  const [drawWaypoints, setDrawWaypoints] = useState<[number, number][]>([]); // [lat, lng]
  const drawMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const [generatingPath, setGeneratingPath] = useState(false);
  const [drawnGeometry, setDrawnGeometry] = useState<any>(null);
  const [savingDraw, setSavingDraw] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchPreviewMarkerRef = useRef<mapboxgl.Marker | null>(null);

  const filteredStops = filterRouteId === 'all'
    ? stops
    : stops.filter(s => s.route_id === filterRouteId);

  // Reverse geocode a lat/lng to get a place/road name
  const reverseGeocode = useCallback(async (lat: number, lng: number): Promise<string> => {
    try {
      const res = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?types=poi,address,neighborhood,locality,place&language=bn,en&access_token=${MAPBOX_TOKEN}`
      );
      if (!res.ok) return '';
      const data = await res.json();
      if (data.features?.length > 0) {
        // Prefer shorter, more specific names
        const feature = data.features[0];
        const name = feature.text || feature.place_name?.split(',')[0] || '';
        return name;
      }
    } catch (e) {
      console.warn('[StopMapEditor] Reverse geocode failed:', e);
    }
    return '';
  }, []);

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

    // Reverse geocode for auto-naming
    const autoName = await reverseGeocode(lat, lng);
    const stopName = autoName || `Stop ${newOrder}`;

    // Shift all stops with order >= newOrder
    const toShift = routeStops.filter(s => s.stop_order >= newOrder).sort((a, b) => b.stop_order - a.stop_order);
    for (const s of toShift) {
      await supabase.from('route_stops').update({ stop_order: s.stop_order + 1 }).eq('id', s.id);
    }

    // Insert new stop
    const { error } = await supabase.from('route_stops').insert({
      route_id: routeId,
      name: stopName,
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

    // Skip rebuilding if user is editing a stop name
    if (selectedStop) return;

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

      // Click to select for renaming
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        setSelectedStop(stop);
        setEditName(stop.name);
      });

      const popup = new mapboxgl.Popup({ offset: 15, maxWidth: '220px' })
        .setHTML(`
          <div style="font-family:system-ui;">
            <strong style="font-size:13px;">${stop.name}</strong><br/>
            <span style="font-size:11px;color:#666;">${routeName} · Stop #${stop.stop_order}</span><br/>
            <span style="font-size:10px;color:#666;">📍 ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}</span>
            ${hasChange ? '<br/><span style="font-size:10px;color:#f59e0b;font-weight:600;">⚠ Unsaved</span>' : ''}
            <br/><span style="font-size:10px;color:#6366f1;cursor:pointer;">Click marker to rename</span>
          </div>
        `);
      marker.setPopup(popup);

      marker.on('dragend', async () => {
        const lngLat = marker.getLngLat();
        const autoName = await reverseGeocode(lngLat.lat, lngLat.lng);
        setPendingChanges(prev => {
          const next = new Map(prev);
          next.set(stop.id, { lat: lngLat.lat, lng: lngLat.lng, autoName: autoName || undefined });
          return next;
        });
        if (autoName) {
          toast.info(`📍 "${autoName}" detected — will update name on Save`);
        }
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
  }, [filteredStops, routes, pendingChanges, mapLoaded, filterRouteId, clearOverlays, getStopPos, fetchRoutePath, addMidpointMarkers, selectedStop]);

  const saveChanges = async () => {
    if (pendingChanges.size === 0) return;
    setSaving(true);

    let errors = 0;
    const affectedRouteIds = new Set<string>();

    for (const [stopId, pos] of pendingChanges) {
      const stop = stops.find(s => s.id === stopId);
      if (stop) affectedRouteIds.add(stop.route_id);
      const updateData: any = { latitude: pos.lat, longitude: pos.lng };
      // Auto-rename if reverse geocoding found a name
      if (pos.autoName) updateData.name = pos.autoName;
      const { error } = await supabase
        .from('route_stops')
        .update(updateData)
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

  const handleRenameSave = async () => {
    if (!selectedStop || !editName.trim()) return;
    setSavingName(true);
    const { error } = await supabase.from('route_stops').update({ name: editName.trim() }).eq('id', selectedStop.id);
    setSavingName(false);
    if (error) toast.error('Failed: ' + error.message);
    else {
      toast.success(`Renamed to "${editName.trim()}"`);
      setSelectedStop(null);
      onStopsUpdated();
    }
  };

  const handleDeleteStop = async () => {
    if (!selectedStop) return;
    const routeId = selectedStop.route_id;
    const deletedOrder = selectedStop.stop_order;
    setDeleting(true);

    // Delete the stop
    const { error } = await supabase.from('route_stops').delete().eq('id', selectedStop.id);
    if (error) {
      toast.error('Failed to delete: ' + error.message);
      setDeleting(false);
      return;
    }

    // Re-order remaining stops
    const remaining = stops
      .filter(s => s.route_id === routeId && s.id !== selectedStop.id && s.stop_order > deletedOrder)
      .sort((a, b) => a.stop_order - b.stop_order);
    for (const s of remaining) {
      await supabase.from('route_stops').update({ stop_order: s.stop_order - 1 }).eq('id', s.id);
    }

    // Re-generate route geometry from remaining stops
    const allRemaining = stops
      .filter(s => s.route_id === routeId && s.id !== selectedStop.id)
      .sort((a, b) => a.stop_order - b.stop_order);
    if (allRemaining.length >= 2) {
      const waypoints = allRemaining.map(s => ({ latitude: s.latitude, longitude: s.longitude }));
      const roadPath = await fetchRoadRoute(waypoints);
      const coords = roadPath && roadPath.length > 1
        ? roadPath
        : allRemaining.map(s => [s.longitude, s.latitude]);
      await supabase.from('routes').update({
        route_geometry: { type: 'LineString', coordinates: coords },
      }).eq('id', routeId);
    }

    setDeleting(false);
    setSelectedStop(null);
    toast.success('Stop deleted & route path updated');
    onStopsUpdated();
  };

  const resetChanges = () => {
    setPendingChanges(new Map());
  };

  // === Place Search Logic (Hybrid: Mapbox + Nominatim like landing page) ===
  const handleSearch = useCallback(async (query: string) => {
    setSearchQuery(query);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (query.trim().length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }
    searchTimeoutRef.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        const bbox = '88.0,20.0,93.0,27.0';
        const mapboxUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${MAPBOX_TOKEN}&country=bd&bbox=${bbox}&limit=3&language=bn,en`;
        const nominatimUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&countrycodes=bd&limit=5&viewbox=88.0,27.0,93.0,20.0&bounded=1&accept-language=bn,en`;

        const [mapboxRes, nominatimRes] = await Promise.allSettled([
          fetch(mapboxUrl),
          fetch(nominatimUrl),
        ]);

        const results: SearchResult[] = [];
        const seen = new Set<string>();

        // Parse Mapbox results
        if (mapboxRes.status === 'fulfilled' && mapboxRes.value.ok) {
          const data = await mapboxRes.value.json();
          for (const f of data.features || []) {
            const key = `${f.center[0].toFixed(4)},${f.center[1].toFixed(4)}`;
            if (!seen.has(key)) {
              seen.add(key);
              results.push({ id: f.id, place_name: f.place_name, text: f.text, center: f.center });
            }
          }
        }

        // Parse Nominatim results
        if (nominatimRes.status === 'fulfilled' && nominatimRes.value.ok) {
          const data = await nominatimRes.value.json();
          for (const item of data) {
            const lat = parseFloat(item.lat);
            const lng = parseFloat(item.lon);
            const key = `${lng.toFixed(4)},${lat.toFixed(4)}`;
            if (!seen.has(key)) {
              seen.add(key);
              results.push({
                id: `nom-${item.place_id}`,
                place_name: item.display_name,
                text: item.display_name?.split(',')[0] || item.name || '',
                center: [lng, lat],
              });
            }
          }
        }

        setSearchResults(results.slice(0, 8));
        setShowSearchResults(results.length > 0);
      } catch {
        setSearchResults([]);
      }
      setIsSearching(false);
    }, 300);
  }, []);

  const handleSearchResultClick = (result: SearchResult) => {
    const map = mapRef.current;
    if (!map) return;
    // Fly to location
    map.flyTo({ center: result.center, zoom: 15 });
    // Show preview marker
    searchPreviewMarkerRef.current?.remove();
    const el = document.createElement('div');
    el.innerHTML = `<div style="width:32px;height:32px;border-radius:50%;background:#ef4444;border:3px solid white;box-shadow:0 2px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;animation:pulse 1.5s infinite;"><span style="color:white;font-size:14px;">📍</span></div>`;
    searchPreviewMarkerRef.current = new mapboxgl.Marker({ element: el, anchor: 'center' })
      .setLngLat(result.center)
      .addTo(map);
    setShowSearchResults(false);
  };

  const handleAddSearchedStop = async (result: SearchResult) => {
    if (filterRouteId === 'all') {
      toast.error('প্রথমে একটি route সিলেক্ট করুন');
      return;
    }
    const routeStops = stops.filter(s => s.route_id === filterRouteId);
    const newOrder = routeStops.length > 0 ? Math.max(...routeStops.map(s => s.stop_order)) + 1 : 1;
    const [lng, lat] = result.center;

    const { error } = await supabase.from('route_stops').insert({
      route_id: filterRouteId,
      name: result.text || result.place_name.split(',')[0],
      latitude: lat,
      longitude: lng,
      stop_order: newOrder,
    });

    if (error) {
      toast.error('Stop যোগ করতে সমস্যা: ' + error.message);
    } else {
      toast.success(`"${result.text}" stop #${newOrder} হিসেবে যোগ হয়েছে!`);
      searchPreviewMarkerRef.current?.remove();
      setSearchQuery('');
      setSearchResults([]);
      onStopsUpdated();
    }
  };

  const clearSearch = () => {
    setSearchQuery('');
    setSearchResults([]);
    setShowSearchResults(false);
    searchPreviewMarkerRef.current?.remove();
  };

  // === Drawing Mode Logic ===
  useEffect(() => { isFreehandRef.current = isFreehand; }, [isFreehand]);

  // Click-to-draw handler
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const onClick = (e: mapboxgl.MapMouseEvent) => {
      if (!isDrawing || isFreehandRef.current) return;
      setDrawWaypoints(prev => [...prev, [e.lngLat.lat, e.lngLat.lng]]);
    };
    map.on('click', onClick);
    if (isDrawing) map.getCanvas().style.cursor = 'crosshair';
    return () => {
      map.off('click', onClick);
      map.getCanvas().style.cursor = '';
    };
  }, [isDrawing, isFreehand]);

  // Freehand drawing handler
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isDrawing || !isFreehand) return;
    const canvas = map.getCanvas();
    const MIN_DIST = 12;
    let lastPos: { x: number; y: number } | null = null;

    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      isDrawingFreehandRef.current = true;
      lastPos = { x: e.clientX, y: e.clientY };
      map.dragPan.disable();
      const rect = canvas.getBoundingClientRect();
      const pt = map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
      setDrawWaypoints(prev => [...prev, [pt.lat, pt.lng]]);
    };
    const onMove = (e: MouseEvent) => {
      if (!isDrawingFreehandRef.current) return;
      e.preventDefault();
      if (lastPos) {
        const dx = e.clientX - lastPos.x, dy = e.clientY - lastPos.y;
        if (Math.sqrt(dx * dx + dy * dy) < MIN_DIST) return;
      }
      lastPos = { x: e.clientX, y: e.clientY };
      const rect = canvas.getBoundingClientRect();
      const pt = map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
      setDrawWaypoints(prev => [...prev, [pt.lat, pt.lng]]);
    };
    const onUp = () => {
      if (!isDrawingFreehandRef.current) return;
      isDrawingFreehandRef.current = false;
      lastPos = null;
      map.dragPan.enable();
    };

    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mouseup', onUp);
    canvas.addEventListener('mouseleave', onUp);
    return () => {
      canvas.removeEventListener('mousedown', onDown);
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('mouseup', onUp);
      canvas.removeEventListener('mouseleave', onUp);
      map.dragPan.enable();
      isDrawingFreehandRef.current = false;
    };
  }, [isDrawing, isFreehand]);

  // Render draw waypoints & generated path
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    // Clear draw markers
    drawMarkersRef.current.forEach(m => m.remove());
    drawMarkersRef.current = [];
    if (map.getLayer('draw-line')) map.removeLayer('draw-line');
    if (map.getSource('draw-line')) map.removeSource('draw-line');
    if (map.getLayer('draw-path')) map.removeLayer('draw-path');
    if (map.getSource('draw-path')) map.removeSource('draw-path');

    if (drawWaypoints.length === 0 && !drawnGeometry) return;

    // Waypoint markers
    drawWaypoints.forEach((wp, i) => {
      const el = document.createElement('div');
      el.innerHTML = `<div style="width:20px;height:20px;border-radius:50%;background:#ef4444;border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;"><span style="color:white;font-size:9px;font-weight:700;">${i + 1}</span></div>`;
      const m = new mapboxgl.Marker({ element: el, anchor: 'center' }).setLngLat([wp[1], wp[0]]).addTo(map);
      drawMarkersRef.current.push(m);
    });

    if (drawnGeometry?.coordinates) {
      const color = filterRouteId !== 'all' ? getRouteColor(filterRouteId) : '#ef4444';
      map.addSource('draw-path', {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: drawnGeometry },
      });
      map.addLayer({
        id: 'draw-path', type: 'line', source: 'draw-path',
        paint: { 'line-color': color, 'line-width': 5, 'line-opacity': 0.9 },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });
    } else if (drawWaypoints.length > 1) {
      const coords = drawWaypoints.map(wp => [wp[1], wp[0]] as [number, number]);
      map.addSource('draw-line', {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } },
      });
      map.addLayer({
        id: 'draw-line', type: 'line', source: 'draw-line',
        paint: { 'line-color': '#94a3b8', 'line-width': 2, 'line-opacity': 0.6, 'line-dasharray': [2, 2] },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });
    }
  }, [drawWaypoints, drawnGeometry, mapLoaded, filterRouteId]);

  const generateDrawPath = async () => {
    if (drawWaypoints.length < 2) { toast.error('কমপক্ষে ২টি waypoint দিন'); return; }
    setGeneratingPath(true);
    toast.loading('OSRM থেকে road path তৈরি হচ্ছে...', { id: 'draw-osrm' });
    try {
      const BATCH = 80;
      const allCoords: number[][] = [];
      for (let i = 0; i < drawWaypoints.length - 1; i += BATCH - 1) {
        const batch = drawWaypoints.slice(i, Math.min(i + BATCH, drawWaypoints.length));
        if (batch.length < 2) break;
        const coordStr = batch.map(wp => `${wp[1]},${wp[0]}`).join(';');
        const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`);
        const data = await res.json();
        if (data.code !== 'Ok' || !data.routes?.[0]) {
          toast.error('OSRM route তৈরি করতে পারেনি', { id: 'draw-osrm' });
          setGeneratingPath(false);
          return;
        }
        const coords = data.routes[0].geometry.coordinates;
        allCoords.push(...(allCoords.length > 0 ? coords.slice(1) : coords));
      }
      setDrawnGeometry({ type: 'LineString', coordinates: allCoords });
      toast.success(`${allCoords.length} points এর road path তৈরি হয়েছে!`, { id: 'draw-osrm' });
    } catch {
      toast.error('Road path তৈরিতে সমস্যা', { id: 'draw-osrm' });
    }
    setGeneratingPath(false);
  };

  const saveDrawnPath = async () => {
    if (!drawnGeometry || filterRouteId === 'all') return;
    setSavingDraw(true);
    const { error } = await supabase
      .from('routes')
      .update({ route_geometry: drawnGeometry })
      .eq('id', filterRouteId);
    if (error) {
      toast.error('Save করতে সমস্যা: ' + error.message);
    } else {
      toast.success('Route path সেভ হয়েছে!');
      setDrawWaypoints([]);
      setDrawnGeometry(null);
      setIsDrawing(false);
      clearRouteCache();
      onStopsUpdated();
    }
    setSavingDraw(false);
  };

  const clearDraw = () => { setDrawWaypoints([]); setDrawnGeometry(null); };
  const undoDraw = () => { setDrawWaypoints(prev => prev.slice(0, -1)); setDrawnGeometry(null); };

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

      {/* Place search */}
      <div className="relative mb-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={e => handleSearch(e.target.value)}
              placeholder="🔍 জায়গা খুঁজুন ও stop যোগ করুন..."
              className="pl-9 pr-8 rounded-xl h-9 text-sm"
              onFocus={() => searchResults.length > 0 && setShowSearchResults(true)}
            />
            {searchQuery && (
              <button onClick={clearSearch} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {isSearching && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
        </div>

        {showSearchResults && searchResults.length > 0 && (
          <div className="absolute z-50 top-full mt-1 left-0 right-0 bg-background border border-border rounded-xl shadow-lg overflow-hidden">
            {searchResults.map(result => (
              <div
                key={result.id}
                className="flex items-center justify-between px-3 py-2 hover:bg-muted/60 cursor-pointer border-b border-border/50 last:border-0"
              >
                <div
                  className="flex items-center gap-2 flex-1 min-w-0"
                  onClick={() => handleSearchResultClick(result)}
                >
                  <MapPin className="w-4 h-4 text-primary flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{result.text}</p>
                    <p className="text-xs text-muted-foreground truncate">{result.place_name}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-lg h-7 text-xs ml-2 flex-shrink-0"
                  onClick={(e) => { e.stopPropagation(); handleAddSearchedStop(result); }}
                  disabled={filterRouteId === 'all'}
                  title={filterRouteId === 'all' ? 'Route সিলেক্ট করুন' : 'Stop হিসেবে যোগ করুন'}
                >
                  <Plus className="w-3 h-3 mr-1" /> Add
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {filterRouteId !== 'all' && (
        <div className="flex flex-wrap items-center gap-2 mb-3 p-2 rounded-lg bg-muted/50">
          <Button
            variant={isDrawing && !isFreehand ? 'default' : 'outline'}
            size="sm"
            className={`rounded-xl h-8 ${isDrawing && !isFreehand ? 'gradient-primary text-primary-foreground' : ''}`}
            onClick={() => { setIsDrawing(!isDrawing); setIsFreehand(false); }}
          >
            <MousePointerClick className="w-3.5 h-3.5 mr-1" />
            {isDrawing && !isFreehand ? 'Click ON' : 'Click Draw'}
          </Button>
          <Button
            variant={isDrawing && isFreehand ? 'default' : 'outline'}
            size="sm"
            className={`rounded-xl h-8 ${isDrawing && isFreehand ? 'gradient-primary text-primary-foreground' : ''}`}
            onClick={() => { setIsDrawing(true); setIsFreehand(!isFreehand); }}
          >
            <Pencil className="w-3.5 h-3.5 mr-1" />
            {isDrawing && isFreehand ? 'Freehand ON' : 'Freehand'}
          </Button>

          {drawWaypoints.length > 0 && (
            <>
              <span className="text-xs text-muted-foreground">{drawWaypoints.length} pts</span>
              <Button variant="outline" size="sm" className="rounded-xl h-7 text-xs" onClick={undoDraw}>
                <Undo2 className="w-3 h-3 mr-1" /> Undo
              </Button>
              <Button variant="outline" size="sm" className="rounded-xl h-7 text-xs text-destructive" onClick={clearDraw}>
                <Trash2 className="w-3 h-3 mr-1" /> Clear
              </Button>
              {!drawnGeometry ? (
                <Button size="sm" className="rounded-xl h-7 text-xs gradient-primary text-primary-foreground" onClick={generateDrawPath} disabled={drawWaypoints.length < 2 || generatingPath}>
                  {generatingPath ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : null}
                  🛣️ Generate
                </Button>
              ) : (
                <Button size="sm" className="rounded-xl h-7 text-xs gradient-primary text-primary-foreground" onClick={saveDrawnPath} disabled={savingDraw}>
                  {savingDraw ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Save className="w-3 h-3 mr-1" />}
                  Save Path
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <div className="relative">
        <div
          ref={mapContainerRef}
          className="w-full rounded-xl overflow-hidden border-2 border-border"
          style={{ height: 450, borderColor: isDrawing ? 'hsl(var(--primary))' : undefined }}
        />

        {/* Rename panel overlay */}
        {selectedStop && (
          <div className="absolute top-3 left-3 right-3 z-10 bg-background/95 backdrop-blur-sm border border-border rounded-xl p-3 shadow-lg">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-primary flex-shrink-0" />
              <span className="text-xs text-muted-foreground">Stop #{selectedStop.stop_order}</span>
              <button onClick={() => setSelectedStop(null)} className="ml-auto text-muted-foreground hover:text-foreground">
                ✕
              </button>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <Input
                value={editName}
                onChange={e => setEditName(e.target.value)}
                className="rounded-lg h-9 text-sm flex-1"
                placeholder="Stop name..."
                autoFocus
                onKeyDown={e => { if (e.key === 'Enter') handleRenameSave(); if (e.key === 'Escape') setSelectedStop(null); }}
              />
              <Button size="sm" className="gradient-primary text-primary-foreground rounded-lg h-9 px-4" onClick={handleRenameSave} disabled={savingName}>
                {savingName ? 'Saving...' : 'Save'}
              </Button>
              <Button size="sm" variant="destructive" className="rounded-lg h-9 px-3" onClick={handleDeleteStop} disabled={deleting}>
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? '...' : ''}
              </Button>
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-muted-foreground mt-2">
        🖱️ Drag stops to adjust | <Plus className="w-3 h-3 inline" /> midpoints to add stops | 🎨 Click Draw / Freehand to draw route path directly
        {isDrawing && !isFreehand && <span className="text-primary font-medium ml-1">🎯 ম্যাপে ক্লিক করুন</span>}
        {isDrawing && isFreehand && <span className="text-primary font-medium ml-1">✏️ মাউস চেপে ধরে আঁকুন</span>}
      </p>
    </div>
  );
}
