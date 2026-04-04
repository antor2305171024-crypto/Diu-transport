import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import {
  Bus, Route, MapPin, Users, Plus, Trash2, Edit, LogOut, Bell, Activity,
  Power, PowerOff, UserPlus, LayoutDashboard, Map, Upload, Link, Check, X, Copy, KeyRound,
  Eye, EyeOff, Search, Save, Wifi, WifiOff, Phone, Car, User, AlertTriangle, ArrowLeft, Shield, Headphones, Mail, CheckCheck, Reply, Send
} from 'lucide-react';
import type { Bus as BusType, Route as RouteType, RouteStop } from '@/lib/types';
import StopMapEditor from '@/components/StopMapEditor';

export default function AdminDashboard() {
  const { signOut, user } = useAuth();
  const [buses, setBuses] = useState<BusType[]>([]);
  const [routes, setRoutes] = useState<RouteType[]>([]);
  const [stops, setStops] = useState<RouteStop[]>([]);
  const [driverAccounts, setDriverAccounts] = useState<any[]>([]);
  const [driverInfoList, setDriverInfoList] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [busLocations, setBusLocations] = useState<any[]>([]);
  const [adminAccounts, setAdminAccounts] = useState<any[]>([]);
  const [supportMessages, setSupportMessages] = useState<any[]>([]);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyingLoading, setReplyingLoading] = useState(false);
  const [supportReplies, setSupportReplies] = useState<any[]>([]);
  const [expandedMsgId, setExpandedMsgId] = useState<string | null>(null);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminName, setNewAdminName] = useState('');

  // Form states
  const [newBusNumber, setNewBusNumber] = useState('');
  const [newBusCapacity, setNewBusCapacity] = useState('50');
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteDesc, setNewRouteDesc] = useState('');
  const [newStopName, setNewStopName] = useState('');
  const [newStopLat, setNewStopLat] = useState('');
  const [newStopLng, setNewStopLng] = useState('');
  const [newStopRouteId, setNewStopRouteId] = useState('');
  const [newStopOrder, setNewStopOrder] = useState('1');
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [editingStopName, setEditingStopName] = useState('');
  const [assignDriverId, setAssignDriverId] = useState('');
  const [assignBusId, setAssignBusId] = useState('');
  const [assignRouteId, setAssignRouteId] = useState('');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMsg, setAnnouncementMsg] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [driverPassword, setDriverPassword] = useState('');
  const [driverName, setDriverName] = useState('');
  const [geoRouteId, setGeoRouteId] = useState('');
  const [geoJsonText, setGeoJsonText] = useState('');
  const [geoSaving, setGeoSaving] = useState(false);
  const [gmapsLink, setGmapsLink] = useState('');
  const [gmapsLoading, setGmapsLoading] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{ email: string; password: string } | null>(null);
  const [resetDriverId, setResetDriverId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  // Bus management states
  const [editingBusId, setEditingBusId] = useState<string | null>(null);
  const [editingBusPassword, setEditingBusPassword] = useState('');
  const [showPasswordIds, setShowPasswordIds] = useState<Set<string>>(new Set());
  const [busSearchQuery, setBusSearchQuery] = useState('');
  const [editingRouteForBusId, setEditingRouteForBusId] = useState<string | null>(null);
  const [busRouteFilter, setBusRouteFilter] = useState<string>('all');
  const [addBusToRouteQuery, setAddBusToRouteQuery] = useState('');
  const [newBusPassword, setNewBusPassword] = useState('');
  // Driver info form states
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverPhone, setNewDriverPhone] = useState('');
  const [newDriverBusId, setNewDriverBusId] = useState('');
  const [newDriverVehicleReg, setNewDriverVehicleReg] = useState('');
  const [editingDriverId, setEditingDriverId] = useState<string | null>(null);
  const [editDriverName, setEditDriverName] = useState('');
  const [editDriverPhone, setEditDriverPhone] = useState('');
  const [editDriverBusId, setEditDriverBusId] = useState('');
  const [editDriverVehicleReg, setEditDriverVehicleReg] = useState('');
  const [driverSearchQuery, setDriverSearchQuery] = useState('');

  useEffect(() => {
    fetchAll();
    const interval = setInterval(() => fetchBusLocations(), 10000);
    return () => clearInterval(interval);
  }, []);

  const fetchAll = () => {
    fetchBuses();
    fetchRoutes();
    fetchStops();
    fetchDriverAccounts();
    fetchDriverInfoList();
    fetchAssignments();
    fetchAnnouncements();
    fetchBusLocations();
    fetchAdminAccounts();
    fetchSupportMessages();
  };

  const fetchBuses = async () => {
    const { data } = await supabase.from('buses').select('*, routes:route_id(id, name, color)').order('bus_number');
    if (data) {
      const sorted = data.sort((a: any, b: any) => {
        const numA = parseInt(a.bus_number.replace(/\D/g, '')) || 0;
        const numB = parseInt(b.bus_number.replace(/\D/g, '')) || 0;
        return numA - numB;
      });
      setBuses(sorted as any);
    }
  };

  const fetchRoutes = async () => {
    const { data } = await supabase.from('routes').select('*');
    if (data) {
      const sorted = (data as RouteType[]).sort((a, b) => {
        const numA = parseInt(a.name.replace(/\D/g, '')) || 0;
        const numB = parseInt(b.name.replace(/\D/g, '')) || 0;
        return numA - numB;
      });
      setRoutes(sorted);
    }
  };

  const fetchStops = async () => {
    const { data } = await supabase.from('route_stops').select('*').order('stop_order');
    if (data) setStops(data as RouteStop[]);
  };

  const fetchDriverAccounts = async () => {
    const { data: roleData } = await supabase
      .from('user_roles')
      .select('user_id')
      .eq('role', 'driver');
    if (!roleData || roleData.length === 0) { setDriverAccounts([]); return; }
    const userIds = roleData.map(r => r.user_id);
    const { data: profileData } = await supabase
      .from('profiles')
      .select('user_id, full_name, email')
      .in('user_id', userIds);
    const merged = roleData.map(r => ({
      user_id: r.user_id,
      profiles: profileData?.find(p => p.user_id === r.user_id) || null,
    }));
    setDriverAccounts(merged);
  };

  const fetchDriverInfoList = async () => {
    const { data } = await supabase
      .from('drivers')
      .select('*, buses:bus_id(id, bus_number)')
      .order('name');
    if (data) setDriverInfoList(data);
  };

  const fetchAssignments = async () => {
    const { data } = await supabase
      .from('driver_assignments')
      .select('*, buses:bus_id(bus_number), routes:route_id(name)')
      .eq('is_active', true);
    if (!data) { setAssignments([]); return; }
    // Fetch driver names separately (no FK to profiles)
    const driverIds = [...new Set(data.map(d => d.driver_id))];
    const { data: profileData } = await supabase
      .from('profiles')
      .select('user_id, full_name')
      .in('user_id', driverIds);
    const merged = data.map(a => ({
      ...a,
      driver_name: profileData?.find(p => p.user_id === a.driver_id)?.full_name || a.driver_id,
    }));
    setAssignments(merged);
  };

  const fetchAnnouncements = async () => {
    const { data } = await supabase.from('announcements').select('*').order('created_at', { ascending: false });
    if (data) setAnnouncements(data);
  };

  const fetchBusLocations = async () => {
    const { data } = await supabase
      .from('bus_locations')
      .select('*, buses:bus_id(bus_number), routes:route_id(name)')
      .eq('is_tracking', true);
    if (data) setBusLocations(data);
  };

  const fetchAdminAccounts = async () => {
    // Fetch both admin and super_admin roles
    const { data: roleData } = await supabase
      .from('user_roles')
      .select('user_id, role')
      .in('role', ['admin', 'super_admin'] as any[]);
    if (!roleData || roleData.length === 0) { setAdminAccounts([]); return; }
    const userIds = roleData.map(r => r.user_id);
    const { data: profileData } = await supabase
      .from('profiles')
      .select('user_id, full_name, email')
      .in('user_id', userIds);
    const merged = roleData.map(r => ({
      user_id: r.user_id,
      role: r.role,
      full_name: profileData?.find(p => p.user_id === r.user_id)?.full_name || '—',
      email: profileData?.find(p => p.user_id === r.user_id)?.email || '—',
    }));
    setAdminAccounts(merged);
  };

  const fetchSupportMessages = async () => {
    const [{ data: msgs }, { data: replies }] = await Promise.all([
      supabase.from('support_messages').select('*').order('created_at', { ascending: false }),
      supabase.from('support_replies').select('*').order('created_at', { ascending: true }),
    ]);
    if (msgs) setSupportMessages(msgs);
    if (replies) setSupportReplies(replies);
  };

  const markSupportRead = async (id: string) => {
    await supabase.from('support_messages').update({ is_read: true }).eq('id', id);
    fetchSupportMessages();
  };

  const deleteSupportMessage = async (id: string) => {
    await supabase.from('support_messages').delete().eq('id', id);
    toast.success('মেসেজ মুছে ফেলা হয়েছে');
    fetchSupportMessages();
  };

  const sendReply = async (messageId: string) => {
    const text = replyText.trim();
    if (!text || !user) return;
    setReplyingLoading(true);
    const { error } = await supabase.from('support_replies').insert({
      message_id: messageId,
      admin_id: user.id,
      reply_text: text,
    });
    if (error) {
      toast.error('Reply পাঠাতে সমস্যা হয়েছে');
    } else {
      toast.success('Reply পাঠানো হয়েছে!');
      setReplyText('');
      setReplyingToId(null);
      fetchSupportMessages();
    }
    setReplyingLoading(false);
  };

  const createAdminAccount = async () => {
    if (!newAdminEmail || !newAdminPassword) { toast.error('ইমেইল ও পাসওয়ার্ড দিন'); return; }
    if (newAdminPassword.length < 6) { toast.error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে'); return; }
    try {
      const { data, error } = await supabase.functions.invoke('create-driver', {
        body: { email: newAdminEmail, password: newAdminPassword, fullName: newAdminName || newAdminEmail },
      });
      if (error) { toast.error(error.message); return; }
      if (data?.error) { toast.error(data.error); return; }
      // Update role from student/driver to admin
      const userId = data?.userId || data?.user_id;
      if (userId) {
        await supabase.from('user_roles').update({ role: 'admin' as any }).eq('user_id', userId);
      }
      toast.success('নতুন অ্যাডমিন তৈরি হয়েছে!');
      setNewAdminEmail(''); setNewAdminPassword(''); setNewAdminName('');
      fetchAdminAccounts();
    } catch (err: any) {
      toast.error(err.message || 'অ্যাডমিন তৈরি করতে সমস্যা হয়েছে');
    }
  };

  const removeAdminRole = async (userId: string) => {
    if (userId === user?.id) { toast.error('আপনি নিজেকে সরাতে পারবেন না!'); return; }
    // Check if the target is a super_admin — only super_admin can remove super_admin (handled by checking current user's role)
    const target = adminAccounts.find((a: any) => a.user_id === userId);
    if (target?.role === 'super_admin') { toast.error('Super Admin কে সরানো যাবে না!'); return; }
    const { error } = await supabase.from('user_roles').update({ role: 'student' as any }).eq('user_id', userId);
    if (error) toast.error(error.message);
    else { toast.success('অ্যাডমিন রোল সরানো হয়েছে'); fetchAdminAccounts(); }
  };

  // CRUD operations
  const addBus = async () => {
    if (!newBusNumber) return;
    const { error } = await supabase.from('buses').insert({
      bus_number: newBusNumber,
      capacity: parseInt(newBusCapacity) || 50,
      password: newBusPassword || null,
    });
    if (error) toast.error(error.message);
    else { toast.success('Bus added'); setNewBusNumber(''); setNewBusCapacity('50'); setNewBusPassword(''); fetchBuses(); }
  };

  const addExistingBusToRoute = async (busId: string, routeId: string) => {
    // Directly update the bus's route_id (admin-assigned route)
    const { error } = await supabase.from('buses').update({ route_id: routeId } as any).eq('id', busId);
    if (error) toast.error(error.message);
    else { toast.success('Bus route assigned'); setAddBusToRouteQuery(''); fetchBuses(); }
  };

  const updateBusRoute = async (busId: string, routeId: string | null) => {
    const { error } = await supabase.from('buses').update({ route_id: routeId } as any).eq('id', busId);
    if (error) toast.error(error.message);
    else { toast.success('Route updated'); fetchBuses(); }
  };

  const deleteBus = async (id: string) => {
    await supabase.from('buses').delete().eq('id', id);
    toast.success('Bus deleted');
    fetchBuses();
  };

  const toggleBus = async (id: string, active: boolean) => {
    await supabase.from('buses').update({ is_active: !active }).eq('id', id);
    fetchBuses();
  };

  const updateBusPassword = async (busId: string, newPassword: string) => {
    if (!newPassword.trim()) { toast.error('পাসওয়ার্ড খালি রাখা যাবে না'); return; }
    const { error } = await supabase.from('buses').update({ password: newPassword.trim() } as any).eq('id', busId);
    if (error) toast.error(error.message);
    else { toast.success('পাসওয়ার্ড আপডেট হয়েছে'); setEditingBusId(null); setEditingBusPassword(''); fetchBuses(); }
  };

  const togglePasswordVisibility = (busId: string) => {
    setShowPasswordIds(prev => {
      const next = new Set(prev);
      if (next.has(busId)) next.delete(busId);
      else next.add(busId);
      return next;
    });
  };

  const addRoute = async () => {
    if (!newRouteName) return;
    const { error } = await supabase.from('routes').insert({
      name: newRouteName,
      description: newRouteDesc || null,
    });
    if (error) toast.error(error.message);
    else { toast.success('Route added'); setNewRouteName(''); setNewRouteDesc(''); fetchRoutes(); }
  };

  const deleteRoute = async (id: string) => {
    await supabase.from('routes').delete().eq('id', id);
    toast.success('Route deleted');
    fetchRoutes();
  };

  const addStop = async () => {
    if (!newStopName || !newStopLat || !newStopLng || !newStopRouteId) return;
    const { error } = await supabase.from('route_stops').insert({
      route_id: newStopRouteId,
      name: newStopName,
      latitude: parseFloat(newStopLat),
      longitude: parseFloat(newStopLng),
      stop_order: parseInt(newStopOrder) || 1,
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Stop added');
      setNewStopName(''); setNewStopLat(''); setNewStopLng('');
      fetchStops();
    }
  };

  const createDriver = async () => {
    if (!driverEmail || !driverPassword) return;
    const savedEmail = driverEmail;
    const savedPassword = driverPassword;
    try {
      const { data, error } = await supabase.functions.invoke('create-driver', {
        body: { email: driverEmail, password: driverPassword, fullName: driverName },
      });
      if (error) { toast.error(error.message || 'Failed to create driver'); return; }
      if (data?.error) { toast.error(data.error); return; }
      setCreatedCredentials({ email: savedEmail, password: savedPassword });
      setDriverEmail(''); setDriverPassword(''); setDriverName('');
      fetchDriverAccounts();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create driver');
    }
  };

  const assignDriver = async () => {
    if (!assignDriverId || !assignBusId) return;
    const { error } = await supabase.from('driver_assignments').insert({
      driver_id: assignDriverId,
      bus_id: assignBusId,
      route_id: assignRouteId || null,
    });
    if (error) toast.error(error.message);
    else { toast.success('Driver assigned'); fetchAssignments(); }
  };

  const deleteAssignment = async (id: string) => {
    const { error } = await supabase.from('driver_assignments').delete().eq('id', id);
    if (error) toast.error(error.message);
    else { toast.success('Assignment deleted'); fetchAssignments(); }
  };

  const deleteAnnouncement = async (id: string) => {
    const { error } = await supabase.from('announcements').delete().eq('id', id);
    if (error) toast.error(error.message);
    else { toast.success('Announcement deleted'); fetchAnnouncements(); }
  };

  const deleteDriver = async (userId: string) => {
    const { error } = await supabase.from('user_roles').delete().eq('user_id', userId).eq('role', 'driver');
    if (error) toast.error(error.message);
    else { toast.success('Driver removed'); fetchDriverAccounts(); }
  };

  const resetDriverPasswordFn = async () => {
    if (!resetDriverId || !resetPassword) return;
    if (resetPassword.length < 6) { toast.error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে'); return; }
    try {
      const { data, error } = await supabase.functions.invoke('reset-driver-password', {
        body: { userId: resetDriverId, newPassword: resetPassword },
      });
      if (error) { toast.error(error.message); return; }
      if (data?.error) { toast.error(data.error); return; }
      const dEmail = driverAccounts.find((d: any) => d.user_id === resetDriverId)?.profiles?.email || '';
      setCreatedCredentials({ email: dEmail, password: resetPassword });
      setResetDriverId(null);
      setResetPassword('');
    } catch (err: any) {
      toast.error(err.message || 'Password reset failed');
    }
  };

  const sendAnnouncement = async () => {
    if (!announcementTitle || !announcementMsg) return;
    const { error } = await supabase.from('announcements').insert({
      title: announcementTitle,
      message: announcementMsg,
      created_by: user!.id,
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Announcement sent');
      setAnnouncementTitle(''); setAnnouncementMsg('');
      fetchAnnouncements();
    }
  };

  const saveRouteGeometry = async () => {
    if (!geoRouteId || !geoJsonText.trim()) {
      toast.error('Select a route and paste coordinates');
      return;
    }
    setGeoSaving(true);
    try {
      // Try to parse the input - support multiple formats
      let geometry: any;
      const trimmed = geoJsonText.trim();
      
      // Try parsing as JSON first
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed.type === 'LineString') {
          geometry = parsed;
        } else if (Array.isArray(parsed)) {
          // Array of [lng, lat] or [[lng, lat], ...]
          geometry = { type: 'LineString', coordinates: parsed };
        } else if (parsed.geometry) {
          geometry = parsed.geometry;
        } else if (parsed.routes?.[0]?.geometry) {
          geometry = parsed.routes[0].geometry;
        } else {
          geometry = { type: 'LineString', coordinates: parsed };
        }
      } catch {
        // Try parsing as simple coordinate pairs (one per line: lng,lat)
        const lines = trimmed.split('\n').filter(l => l.trim());
        const coords = lines.map(line => {
          const parts = line.trim().split(/[,\s]+/).map(Number);
          if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
            return [parts[0], parts[1]];
          }
          return null;
        }).filter(Boolean);
        
        if (coords.length >= 2) {
          geometry = { type: 'LineString', coordinates: coords };
        } else {
          toast.error('Could not parse coordinates. Use GeoJSON LineString or "lng,lat" per line.');
          setGeoSaving(false);
          return;
        }
      }

      const { error } = await supabase
        .from('routes')
        .update({ route_geometry: geometry } as any)
        .eq('id', geoRouteId);

      if (error) {
        toast.error(error.message);
      } else {
        const coordCount = geometry?.coordinates?.length || 0;
        toast.success(`Route geometry saved! (${coordCount} points)`);
        setGeoJsonText('');
        fetchRoutes();
      }
    } catch (e: any) {
      toast.error('Failed to save: ' + e.message);
    }
    setGeoSaving(false);
  };

  const clearRouteGeometry = async (routeId: string) => {
    const { error } = await supabase
      .from('routes')
      .update({ route_geometry: null } as any)
      .eq('id', routeId);
    if (error) toast.error(error.message);
    else { toast.success('Route geometry cleared'); fetchRoutes(); }
  };

  // Parse Google Maps link and fetch route via OSRM
  // Extract coordinates from Google Maps URL - handles all formats
  const extractCoordsFromGoogleMapsUrl = (url: string): [number, number][] => {
    const coords: [number, number][] = [];
    const addCoord = (lat: number, lng: number) => {
      // Validate Bangladesh-ish range broadly (allow some margin)
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        // Deduplicate
        if (!coords.some(c => Math.abs(c[0] - lng) < 0.0001 && Math.abs(c[1] - lat) < 0.0001)) {
          coords.push([lng, lat]); // OSRM expects [lng, lat]
        }
      }
    };

    // 1. /dir/lat,lng/lat,lng/ pattern
    const dirMatch = url.match(/\/dir\/(.+?)(?:\?|$|@)/);
    if (dirMatch) {
      const parts = dirMatch[1].split('/');
      for (const part of parts) {
        const m = part.match(/^(-?\d+\.?\d*),\s*(-?\d+\.?\d*)$/);
        if (m) addCoord(parseFloat(m[1]), parseFloat(m[2]));
      }
    }

    // 2. @lat,lng,zoom pattern (viewport center)
    const atMatch = url.match(/@(-?\d+\.?\d+),(-?\d+\.?\d+)/);
    if (atMatch) {
      addCoord(parseFloat(atMatch[1]), parseFloat(atMatch[2]));
    }

    // 3. !3d (lat) and !4d (lng) encoded data params
    const lat3d = [...url.matchAll(/!3d(-?\d+\.?\d+)/g)];
    const lng4d = [...url.matchAll(/!4d(-?\d+\.?\d+)/g)];
    for (let i = 0; i < Math.min(lat3d.length, lng4d.length); i++) {
      addCoord(parseFloat(lat3d[i][1]), parseFloat(lng4d[i][1]));
    }

    // 4. ?q=lat,lng or &ll=lat,lng
    const qMatch = url.match(/[?&](?:q|ll|center|destination|origin)=(-?\d+\.?\d+),(-?\d+\.?\d+)/);
    if (qMatch) addCoord(parseFloat(qMatch[1]), parseFloat(qMatch[2]));

    // 5. /place/lat,lng pattern
    const placeMatch = url.match(/\/place\/(-?\d+\.?\d+),(-?\d+\.?\d+)/);
    if (placeMatch) addCoord(parseFloat(placeMatch[1]), parseFloat(placeMatch[2]));

    // 6. Fallback: extract ALL decimal coordinate pairs from the entire URL
    const allPairs = [...url.matchAll(/(-?\d{1,3}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/g)];
    for (const m of allPairs) {
      const a = parseFloat(m[1]), b = parseFloat(m[2]);
      // Determine which is lat/lng based on BD range (lat ~20-27, lng ~88-93)
      if (a >= 15 && a <= 35 && b >= 80 && b <= 100) addCoord(a, b);
      else if (b >= 15 && b <= 35 && a >= 80 && a <= 100) addCoord(b, a);
      else if (a >= -90 && a <= 90 && b >= -180 && b <= 180) addCoord(a, b);
    }

    return coords;
  };

  // Geocode a place name using Nominatim
  const geocodePlace = async (name: string): Promise<[number, number] | null> => {
    try {
      const query = encodeURIComponent(name.replace(/\+/g, ' '));
      const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${query}&format=json&limit=1&countrycodes=bd`);
      const data = await res.json();
      if (data?.[0]) return [parseFloat(data[0].lon), parseFloat(data[0].lat)];
    } catch { }
    return null;
  };

  // Extract place names from Google Maps /dir/ URL
  const extractPlaceNames = (url: string): string[] => {
    const dirMatch = url.match(/\/dir\/(.+?)(?:\?|$|@)/);
    if (!dirMatch) return [];
    const parts = dirMatch[1].split('/').filter(p => p.trim());
    return parts.filter(p => !p.match(/^-?\d+\.?\d*,\s*-?\d+\.?\d*$/));
  };

  const importFromGoogleMapsLink = async () => {
    if (!geoRouteId) {
      toast.error('আগে একটি route select করুন');
      return;
    }
    if (!gmapsLink.trim()) {
      toast.error('Google Maps link paste করুন');
      return;
    }

    setGmapsLoading(true);
    try {
      const url = gmapsLink.trim();
      let coords = extractCoordsFromGoogleMapsUrl(url);

      // If not enough coords, try geocoding place names from the URL
      if (coords.length < 2) {
        const placeNames = extractPlaceNames(url);
        if (placeNames.length > 0) {
          toast.loading(`${placeNames.length}টি স্থানের নাম পাওয়া গেছে, geocoding হচ্ছে...`, { id: 'gmaps' });
          for (const name of placeNames) {
            const result = await geocodePlace(name);
            if (result) {
              if (!coords.some(c => Math.abs(c[0] - result[0]) < 0.001 && Math.abs(c[1] - result[1]) < 0.001)) {
                coords.push(result);
              }
            }
          }
        }
      }

      if (coords.length < 2) {
        toast.error('Link থেকে যথেষ্ট coordinates পাওয়া যায়নি। Google Maps এ দুটি স্থানের directions খুলে সেই URL copy করুন।', { id: 'gmaps' });
        setGmapsLoading(false);
        return;
      }

      toast.loading(`${coords.length}টি waypoint পাওয়া গেছে, road path আনা হচ্ছে...`, { id: 'gmaps' });

      // Chunk for OSRM (max 100 waypoints per request)
      const BATCH = 80;
      const allRouteCoords: number[][] = [];
      for (let i = 0; i < coords.length - 1; i += BATCH - 1) {
        const batch = coords.slice(i, Math.min(i + BATCH, coords.length));
        if (batch.length < 2) break;
        const coordString = batch.map(c => `${c[0]},${c[1]}`).join(';');
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson`;
        const response = await fetch(osrmUrl);
        const data = await response.json();
        if (data.code !== 'Ok' || !data.routes?.[0]?.geometry) {
          toast.error('Road path আনতে সমস্যা হয়েছে', { id: 'gmaps' });
          setGmapsLoading(false);
          return;
        }
        const batchCoords = data.routes[0].geometry.coordinates;
        allRouteCoords.push(...(allRouteCoords.length > 0 ? batchCoords.slice(1) : batchCoords));
      }

      const geometry = { type: 'LineString', coordinates: allRouteCoords };
      setGeoJsonText(JSON.stringify(geometry, null, 2));
      toast.success(`✅ ${allRouteCoords.length} points এর road path পাওয়া গেছে! এবার Save করুন।`, { id: 'gmaps' });
      setGmapsLink('');
    } catch (err) {
      toast.error('Link parse করতে সমস্যা হয়েছে', { id: 'gmaps' });
    }
    setGmapsLoading(false);
  };

  const StatCard = ({ icon: Icon, label, value, color }: any) => (
    <div className="glass-card p-4">
      <div className={`w-10 h-10 rounded-xl ${color} flex items-center justify-center mb-3`}>
        <Icon className="w-5 h-5 text-primary-foreground" />
      </div>
      <p className="text-2xl font-bold text-foreground">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="gradient-dark p-4 sm:p-6 pb-14 sm:pb-16 rounded-b-3xl">
        <div className="flex items-center justify-between mb-4 sm:mb-6">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-primary/20 flex items-center justify-center">
              <LayoutDashboard className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
            </div>
            <div>
              <h1 className="font-bold text-sm sm:text-base text-primary-foreground">Admin Dashboard</h1>
              <p className="text-[10px] sm:text-xs text-primary-foreground/60">UniTrack Management</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="text-primary-foreground/70 hover:text-primary-foreground rounded-xl h-9 w-9" onClick={signOut}>
            <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
          </Button>
        </div>
      </div>

      <div className="px-3 sm:px-4 lg:px-6 -mt-10 pb-8 max-w-4xl mx-auto">
        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 mb-4 sm:mb-6">
          <StatCard icon={Bus} label="Total Buses" value={buses.length} color="gradient-primary" />
          <StatCard icon={Route} label="Routes" value={routes.length} color="gradient-success" />
          <StatCard icon={Users} label="Drivers" value={driverInfoList.length} color="gradient-warning" />
          <StatCard icon={Activity} label="Active Now" value={busLocations.length} color="gradient-danger" />
        </div>

        <Tabs defaultValue="buses" className="w-full">
          <div className="sticky top-0 z-30 -mx-3 sm:-mx-4 lg:-mx-6 px-3 sm:px-4 lg:px-6 py-2 bg-background/90 backdrop-blur-lg">
            <TabsList className="w-full flex gap-1.5 sm:gap-2 bg-transparent p-0 pt-3 h-auto overflow-x-auto overflow-y-visible no-scrollbar">
              <TabsTrigger value="buses" className="flex-shrink-0 flex-1 min-w-[60px] rounded-2xl text-[10px] sm:text-xs font-bold py-2 sm:py-3 border-0 transition-all duration-300 bg-[hsl(217_91%_60%/0.15)] text-primary shadow-sm hover:shadow-md hover:scale-[1.03] data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-lg data-[state=active]:scale-105">
                <Bus className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />Buses
              </TabsTrigger>
              <TabsTrigger value="routes" className="flex-shrink-0 flex-1 min-w-[60px] rounded-2xl text-[10px] sm:text-xs font-bold py-2 sm:py-3 border-0 transition-all duration-300 bg-[hsl(142_71%_45%/0.15)] text-success shadow-sm hover:shadow-md hover:scale-[1.03] data-[state=active]:bg-success data-[state=active]:text-success-foreground data-[state=active]:shadow-lg data-[state=active]:scale-105">
                <Route className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />Routes
              </TabsTrigger>
              <TabsTrigger value="drivers" className="flex-shrink-0 flex-1 min-w-[60px] rounded-2xl text-[10px] sm:text-xs font-bold py-2 sm:py-3 border-0 transition-all duration-300 bg-[hsl(262_83%_58%/0.15)] text-accent shadow-sm hover:shadow-md hover:scale-[1.03] data-[state=active]:bg-accent data-[state=active]:text-accent-foreground data-[state=active]:shadow-lg data-[state=active]:scale-105">
                <Users className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />Drivers
              </TabsTrigger>
              <TabsTrigger value="announce" className="flex-shrink-0 flex-1 min-w-[60px] rounded-2xl text-[10px] sm:text-xs font-bold py-2 sm:py-3 border-0 transition-all duration-300 bg-[hsl(38_92%_50%/0.15)] text-warning shadow-sm hover:shadow-md hover:scale-[1.03] data-[state=active]:bg-warning data-[state=active]:text-warning-foreground data-[state=active]:shadow-lg data-[state=active]:scale-105">
                <Bell className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />Announce
              </TabsTrigger>
              <TabsTrigger value="live" className="flex-shrink-0 flex-1 min-w-[60px] rounded-2xl text-[10px] sm:text-xs font-bold py-2 sm:py-3 border-0 transition-all duration-300 bg-[hsl(0_84%_60%/0.15)] text-destructive shadow-sm hover:shadow-md hover:scale-[1.03] data-[state=active]:bg-destructive data-[state=active]:text-destructive-foreground data-[state=active]:shadow-lg data-[state=active]:scale-105">
                <Activity className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />Live
              </TabsTrigger>
              <TabsTrigger value="admins" className="flex-shrink-0 flex-1 min-w-[60px] rounded-2xl text-[10px] sm:text-xs font-bold py-2 sm:py-3 border-0 transition-all duration-300 bg-[hsl(200_80%_50%/0.15)] text-sky-500 shadow-sm hover:shadow-md hover:scale-[1.03] data-[state=active]:bg-sky-500 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=active]:scale-105">
                <Shield className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />Admins
              </TabsTrigger>
              <TabsTrigger value="support" className="flex-shrink-0 flex-1 min-w-[60px] rounded-2xl text-[10px] sm:text-xs font-bold py-2 sm:py-3 border-0 transition-all duration-300 bg-[hsl(280_80%_55%/0.15)] text-purple-500 shadow-sm hover:shadow-md hover:scale-[1.03] data-[state=active]:bg-purple-500 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=active]:scale-105 relative overflow-visible">
                <Headphones className="w-3 h-3 sm:w-4 sm:h-4 mr-1" /><span>Support</span>
                {supportMessages.filter(m => !m.is_read).length > 0 && (
                  <span className="absolute -top-2 -left-2 z-10 min-w-5 h-5 px-1 rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground flex items-center justify-center shadow-lg ring-2 ring-background">
                    {supportMessages.filter(m => !m.is_read).length}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
          </div>

          {/* BUSES TAB */}
          <TabsContent value="buses">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass-card p-3 sm:p-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  {busRouteFilter !== 'all' && (
                    <button
                      onClick={() => { setBusRouteFilter('all'); setAddBusToRouteQuery(''); }}
                      className="w-8 h-8 rounded-xl flex items-center justify-center bg-muted hover:bg-muted/80 transition-colors shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4 text-foreground" />
                    </button>
                  )}
                  <div>
                    <h3 className="font-bold text-foreground text-sm sm:text-base">Bus Fleet</h3>
                    <p className="text-[10px] text-muted-foreground">
                      {busRouteFilter !== 'all' && busRouteFilter !== 'unassigned'
                        ? `${buses.filter((b: any) => b.route_id === busRouteFilter).length} buses assigned • ${buses.length} total`
                        : busRouteFilter === 'unassigned'
                          ? `${buses.filter((b: any) => !b.route_id).length} unassigned • ${buses.length} total`
                          : `${buses.length} buses • ${busLocations.length} live`
                      }
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Select value={busRouteFilter} onValueChange={(val) => { setBusRouteFilter(val); setAddBusToRouteQuery(''); }}>
                    <SelectTrigger className="h-8 text-xs rounded-xl w-[140px] shrink-0">
                      <Route className="w-3 h-3 mr-1 text-primary" />
                      <SelectValue placeholder="Route" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">সব Bus</SelectItem>
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {routes.map(r => (
                        <SelectItem key={r.id} value={r.id}>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: r.color || 'hsl(var(--primary))' }} />
                            {r.name}
                            <span className="text-muted-foreground ml-auto">({buses.filter((b: any) => b.route_id === r.id).length})</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="relative flex-1 sm:w-40 sm:flex-initial">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Search bus..."
                      value={busSearchQuery}
                      onChange={e => setBusSearchQuery(e.target.value)}
                      className="pl-8 h-8 text-xs rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Route summary + add existing bus when route filtered */}
              {busRouteFilter !== 'all' && busRouteFilter !== 'unassigned' && (() => {
                const selectedRoute = routes.find(r => r.id === busRouteFilter);
                const busesInRoute = buses.filter((b: any) => b.route_id === busRouteFilter);
                const liveBusesInRoute = busesInRoute.filter((b: any) => busLocations.some((l: any) => l.bus_id === b.id));
                // Buses NOT assigned to this route (candidates to add)
                const unassignedOrOtherBuses = buses.filter((b: any) => !b.route_id || b.route_id !== busRouteFilter);
                const q = addBusToRouteQuery.toLowerCase().trim();
                const suggestions = q ? unassignedOrOtherBuses.filter((b: any) =>
                  b.bus_number.toLowerCase().includes(q) ||
                  b.bus_number.replace(/\D/g, '').includes(q.replace(/\D/g, ''))
                ).slice(0, 6) : [];

                return selectedRoute ? (
                  <>
                    <div className="mb-3 p-2.5 rounded-xl border border-primary/20 bg-primary/5 flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: selectedRoute.color || 'hsl(var(--primary))' }}>
                        <Route className="w-4 h-4 text-white" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-bold text-foreground">{selectedRoute.name}</p>
                        <p className="text-[10px] text-muted-foreground">{busesInRoute.length} buses assigned • {liveBusesInRoute.length} live</p>
                      </div>
                    </div>
                    {/* Add existing bus to this route */}
                    <div className="mb-3 relative">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Plus className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-primary" />
                          <Input
                            placeholder="বাস যোগ করুন... (e.g. B01, Bus-1, 01)"
                            value={addBusToRouteQuery}
                            onChange={e => setAddBusToRouteQuery(e.target.value)}
                            className="pl-8 h-9 text-xs rounded-xl border-primary/30 focus:border-primary"
                          />
                        </div>
                      </div>
                      {suggestions.length > 0 && (
                        <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-popover border border-border rounded-xl shadow-lg overflow-hidden">
                          {suggestions.map((bus: any) => {
                            const currentRoute = bus.routes?.name;
                            return (
                              <button
                                key={bus.id}
                                onClick={() => addExistingBusToRoute(bus.id, busRouteFilter)}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-accent transition-colors border-b border-border/50 last:border-0"
                              >
                                <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                                  <Bus className="w-3.5 h-3.5 text-primary" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-bold text-foreground">{bus.bus_number}</p>
                                  <p className="text-[9px] text-muted-foreground">
                                    {currentRoute ? `বর্তমান: ${currentRoute}` : 'কোনো route এ নেই'}
                                  </p>
                                </div>
                                <Plus className="w-3.5 h-3.5 text-primary shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                ) : null;
              })()}

              {/* Add new bus - only show in main "all" view */}
              {busRouteFilter === 'all' && (
                <div className="mb-3 p-3 rounded-xl border border-dashed border-primary/30 bg-primary/5">
                  <p className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-primary" /> নতুন বাস যোগ করুন
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <Input
                      placeholder="Bus ID (e.g. Bus-101)"
                      value={newBusNumber}
                      onChange={e => setNewBusNumber(e.target.value)}
                      className="h-8 text-xs rounded-xl flex-1"
                      onKeyDown={e => e.key === 'Enter' && addBus()}
                    />
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 sm:w-28">
                        <KeyRound className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" />
                        <Input
                          placeholder="Password"
                          value={newBusPassword}
                          onChange={e => setNewBusPassword(e.target.value)}
                          className="pl-7 h-8 text-xs rounded-xl font-mono"
                        />
                      </div>
                      <Input
                        placeholder="Capacity"
                        type="number"
                        value={newBusCapacity}
                        onChange={e => setNewBusCapacity(e.target.value)}
                        className="h-8 text-xs rounded-xl w-20"
                      />
                      <Button onClick={addBus} size="sm" className="h-8 rounded-xl gradient-primary text-primary-foreground shrink-0">
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Compact grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[70vh] overflow-y-auto pr-1">
                {buses.length === 0 && <p className="text-sm text-muted-foreground text-center py-4 col-span-2">কোনো বাস নেই</p>}
                {(() => {
                  // Filter buses based on route selection and search
                  let filteredBuses = buses.filter((b: any) => {
                    if (busSearchQuery.trim() && !b.bus_number.toLowerCase().includes(busSearchQuery.toLowerCase())) return false;
                    if (busRouteFilter === 'all') return true;
                    if (busRouteFilter === 'unassigned') return !b.route_id;
                    return b.route_id === busRouteFilter;
                  });

                  // Sort: live first, then by bus number
                  filteredBuses = filteredBuses.sort((a, b) => {
                    const aLive = busLocations.some((l: any) => l.bus_id === a.id) ? 0 : 1;
                    const bLive = busLocations.some((l: any) => l.bus_id === b.id) ? 0 : 1;
                    if (aLive !== bLive) return aLive - bLive;
                    const numA = parseInt(a.bus_number.replace(/\D/g, '')) || 0;
                    const numB = parseInt(b.bus_number.replace(/\D/g, '')) || 0;
                    return numA - numB;
                  });

                  if (filteredBuses.length === 0) return (
                    <p className="text-sm text-muted-foreground text-center py-8 col-span-2">
                      {busRouteFilter !== 'all' ? 'এই route এ কোনো বাস নেই' : 'কোনো বাস পাওয়া যায়নি'}
                    </p>
                  );

                  return filteredBuses.map((bus: any) => {
                    const location = busLocations.find((l: any) => l.bus_id === bus.id);
                    const isLive = !!location;
                    const liveRouteName = location?.routes?.name || null;
                    const liveRouteId = location?.route_id || null;
                    const liveDriverName = location?.driver_name || null;
                    const busPassword = bus.password || '';
                    const isPasswordVisible = showPasswordIds.has(bus.id);
                    const isEditing = editingBusId === bus.id;
                    const isEditingRoute = editingRouteForBusId === bus.id;

                    // Get admin-assigned route directly from bus (not driver_assignments)
                    const assignedRouteName = bus.routes?.name || null;
                    const assignedRouteId = bus.route_id || null;

                    // Check for mismatch: only show warning when driver is live AND on a different route than admin assigned
                    const routeMismatch = isLive && liveRouteId && assignedRouteId && liveRouteId !== assignedRouteId;

                    return (
                      <motion.div
                        key={bus.id}
                        layout
                        className={`relative rounded-xl p-3 border transition-all ${
                          routeMismatch
                            ? 'bg-warning/5 border-warning/40'
                            : isLive
                              ? 'bg-green-500/5 border-green-500/30 shadow-[0_0_12px_hsl(142_71%_45%/0.15)]'
                              : bus.is_active
                                ? 'bg-muted border-border'
                                : 'bg-muted/50 border-border/50 opacity-60'
                        }`}
                      >
                        {/* Live pulse indicator */}
                        {isLive && (
                          <div className="absolute top-2 right-2">
                            <span className="relative flex h-3 w-3">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                              <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500" />
                            </span>
                          </div>
                        )}

                        {/* Header row: bus number + status */}
                        <div className="flex items-center gap-2 mb-2">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isLive ? 'bg-green-500/20' : bus.is_active ? 'bg-primary/10' : 'bg-muted-foreground/10'
                          }`}>
                            <Bus className={`w-4 h-4 ${
                              isLive ? 'text-green-500' : bus.is_active ? 'text-primary' : 'text-muted-foreground'
                            }`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-bold text-sm text-foreground leading-tight">{bus.bus_number}</p>
                              <button
                                onClick={() => deleteBus(bus.id)}
                                className="text-muted-foreground hover:text-destructive transition-colors p-0.5"
                                title="Delete bus"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {isLive ? (
                                <span className="text-[9px] font-bold text-green-500 flex items-center gap-0.5">
                                  <Wifi className="w-2.5 h-2.5" /> LIVE
                                </span>
                              ) : bus.is_active ? (
                                <span className="text-[9px] font-medium text-muted-foreground flex items-center gap-0.5">
                                  <WifiOff className="w-2.5 h-2.5" /> Offline
                                </span>
                              ) : (
                                <span className="text-[9px] font-medium text-destructive/70 flex items-center gap-0.5">
                                  <PowerOff className="w-2.5 h-2.5" /> Inactive
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Password row */}
                        <div className="flex items-center gap-1.5 mb-1.5 ml-10">
                          <KeyRound className="w-3 h-3 text-muted-foreground shrink-0" />
                          {isEditing ? (
                            <div className="flex items-center gap-1 flex-1">
                              <Input
                                value={editingBusPassword}
                                onChange={e => setEditingBusPassword(e.target.value)}
                                className="h-6 text-xs rounded-md px-2 font-mono flex-1"
                                autoFocus
                                onKeyDown={e => e.key === 'Enter' && updateBusPassword(bus.id, editingBusPassword)}
                              />
                              <button onClick={() => updateBusPassword(bus.id, editingBusPassword)} className="text-green-500 hover:text-green-400">
                                <Save className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => { setEditingBusId(null); setEditingBusPassword(''); }} className="text-muted-foreground hover:text-foreground">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 flex-1">
                              <span className="text-xs font-mono text-foreground/80">
                                {busPassword || '—'}
                              </span>
                              {busPassword && (
                                <button
                                  onClick={() => { navigator.clipboard.writeText(busPassword); toast.success('পাসওয়ার্ড কপি হয়েছে'); }}
                                  className="text-muted-foreground hover:text-primary ml-0.5"
                                  title="Copy password"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                onClick={() => { setEditingBusId(bus.id); setEditingBusPassword(''); }}
                                className="text-muted-foreground hover:text-primary ml-0.5"
                              >
                                <Edit className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Admin Assigned Route row */}
                        <div className="flex items-center gap-1.5 mb-1.5 ml-10">
                          <Route className="w-3 h-3 text-primary shrink-0" />
                          <span className="text-[10px] text-muted-foreground">Assigned:</span>
                          {isEditingRoute ? (
                            <Select
                              value={assignedRouteId || ''}
                              onValueChange={(val) => {
                                updateBusRoute(bus.id, val || null);
                                setEditingRouteForBusId(null);
                              }}
                            >
                              <SelectTrigger className="h-5 text-[10px] rounded-md px-2 flex-1 max-w-[140px]">
                                <SelectValue placeholder="Select route" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="">— None —</SelectItem>
                                {routes.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : (
                            <div className="flex items-center gap-1 flex-1">
                              <span className="text-[10px] font-medium text-primary">{assignedRouteName || '—'}</span>
                              <button
                                onClick={() => setEditingRouteForBusId(bus.id)}
                                className="text-muted-foreground hover:text-primary ml-0.5"
                              >
                                <Edit className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Driver's Live Route row (only when live) */}
                        {isLive && (
                          <div className="flex items-center gap-1.5 ml-10">
                            <Route className="w-3 h-3 text-green-500 shrink-0" />
                            <span className="text-[10px] text-muted-foreground">Driver:</span>
                            <span className={`text-[10px] font-medium ${routeMismatch ? 'text-warning' : 'text-green-500'}`}>
                              {liveRouteName || '—'}
                            </span>
                            {routeMismatch && (
                              <span className="text-warning text-sm ml-1" title="Route mismatch!">⚠️</span>
                            )}
                          </div>
                        )}

                        {/* Mismatch warning banner */}
                        {routeMismatch && (
                          <div className="mt-2 ml-10 text-[9px] font-semibold text-warning bg-warning/10 px-2 py-1 rounded-lg flex items-center gap-1">
                            ⚠️ Driver অন্য route এ চলছে!
                          </div>
                        )}

                        {/* Live driver name */}
                        {isLive && liveDriverName && (
                          <div className="flex items-center gap-1.5 mt-1 ml-10">
                            <Users className="w-3 h-3 text-green-500 shrink-0" />
                            <span className="text-[10px] text-muted-foreground">Driver:</span>
                            <span className="text-[10px] font-medium text-green-500">{liveDriverName}</span>
                          </div>
                        )}
                      </motion.div>
                    );
                  });
                })()}
              </div>
            </motion.div>
          </TabsContent>

          {/* ROUTES TAB */}
          <TabsContent value="routes">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
              <div className="glass-card p-3 sm:p-5">
                <h3 className="font-bold text-foreground mb-3 sm:mb-4 text-sm sm:text-base">Manage Routes</h3>
                <div className="flex flex-col sm:flex-row gap-2 mb-4">
                  <Input placeholder="Route Name" value={newRouteName} onChange={e => setNewRouteName(e.target.value)} className="rounded-xl" />
                  <Input placeholder="Description" value={newRouteDesc} onChange={e => setNewRouteDesc(e.target.value)} className="rounded-xl" />
                  <Button onClick={addRoute} className="gradient-primary text-primary-foreground rounded-xl shrink-0 w-full sm:w-auto">
                    <Plus className="w-4 h-4 mr-1 sm:mr-0" /><span className="sm:hidden">Add Route</span>
                  </Button>
                </div>
                <div className="space-y-2">
                  {routes.map(route => (
                    <div key={route.id} className="flex items-center justify-between p-3 bg-muted rounded-xl">
                      <div className="flex items-center gap-3">
                        <Route className="w-5 h-5 text-primary" />
                        <div>
                          <p className="font-semibold text-sm text-foreground">{route.name}</p>
                          <p className="text-xs text-muted-foreground">{route.description}</p>
                        </div>
                      </div>
                      <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-destructive" onClick={() => deleteRoute(route.id)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass-card p-3 sm:p-5">
                <h3 className="font-bold text-foreground mb-3 sm:mb-4 text-sm sm:text-base">Add Route Stop</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                  <Select value={newStopRouteId} onValueChange={setNewStopRouteId}>
                    <SelectTrigger className="rounded-xl"><SelectValue placeholder="Select Route" /></SelectTrigger>
                    <SelectContent>
                      {routes.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Input placeholder="Stop Name" value={newStopName} onChange={e => setNewStopName(e.target.value)} className="rounded-xl" />
                  <Input placeholder="Latitude" value={newStopLat} onChange={e => setNewStopLat(e.target.value)} className="rounded-xl" />
                  <Input placeholder="Longitude" value={newStopLng} onChange={e => setNewStopLng(e.target.value)} className="rounded-xl" />
                  <Input placeholder="Order" type="number" value={newStopOrder} onChange={e => setNewStopOrder(e.target.value)} className="rounded-xl" />
                  <Button onClick={addStop} className="gradient-primary text-primary-foreground rounded-xl">
                    <Plus className="w-4 h-4 mr-1" /> Add Stop
                  </Button>
                </div>
                <div className="space-y-1 max-h-64 overflow-y-auto">
                  {routes.map(route => {
                    const routeStops = stops.filter(s => s.route_id === route.id).sort((a, b) => a.stop_order - b.stop_order);
                    if (routeStops.length === 0) return null;
                    return (
                      <div key={route.id} className="mb-3">
                        <div className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1.5">
                          <div className="w-2.5 h-2.5 rounded-full" style={{ background: route.color }} />
                          {route.name}
                        </div>
                        {routeStops.map(stop => (
                          <div key={stop.id} className="flex items-center gap-2 p-2 bg-muted rounded-lg text-sm mb-0.5">
                            <span className="text-xs text-muted-foreground w-5 text-center font-mono">{stop.stop_order}</span>
                            <MapPin className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                            {editingStopId === stop.id ? (
                              <>
                                <Input
                                  value={editingStopName}
                                  onChange={e => setEditingStopName(e.target.value)}
                                  className="h-7 text-sm rounded-lg flex-1"
                                  autoFocus
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                      supabase.from('route_stops').update({ name: editingStopName }).eq('id', stop.id).then(({ error }) => {
                                        if (error) toast.error(error.message);
                                        else { toast.success('Stop renamed'); fetchStops(); }
                                      });
                                      setEditingStopId(null);
                                    }
                                    if (e.key === 'Escape') setEditingStopId(null);
                                  }}
                                />
                                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => {
                                  supabase.from('route_stops').update({ name: editingStopName }).eq('id', stop.id).then(({ error }) => {
                                    if (error) toast.error(error.message);
                                    else { toast.success('Stop renamed'); fetchStops(); }
                                  });
                                  setEditingStopId(null);
                                }}>
                                  <Check className="w-3.5 h-3.5 text-green-500" />
                                </Button>
                                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setEditingStopId(null)}>
                                  <X className="w-3.5 h-3.5 text-muted-foreground" />
                                </Button>
                              </>
                            ) : (
                              <>
                                <span className="text-foreground font-medium flex-1">{stop.name}</span>
                                <span className="text-xs text-muted-foreground hidden sm:inline">({stop.latitude.toFixed(4)}, {stop.longitude.toFixed(4)})</span>
                                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => { setEditingStopId(stop.id); setEditingStopName(stop.name); }}>
                                  <Edit className="w-3.5 h-3.5 text-muted-foreground" />
                                </Button>
                                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => {
                                  supabase.from('route_stops').delete().eq('id', stop.id).then(({ error }) => {
                                    if (error) toast.error(error.message);
                                    else { toast.success('Stop deleted'); fetchStops(); }
                                  });
                                }}>
                                  <Trash2 className="w-3.5 h-3.5 text-destructive" />
                                </Button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Route Geometry Editor */}
              <div className="glass-card p-3 sm:p-5">
                <div className="flex items-center gap-2 mb-3 sm:mb-4">
                  <Map className="w-5 h-5 text-primary" />
                  <h3 className="font-bold text-foreground">Route Geometry (Google Maps Path)</h3>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  Google Maps direction link paste করুন, GPX upload করুন, অথবা GeoJSON/coordinates paste করুন।
                </p>

                <Select value={geoRouteId} onValueChange={(v) => {
                  setGeoRouteId(v);
                  const r = routes.find(r => r.id === v);
                  if (r && (r as any).route_geometry) {
                    setGeoJsonText(JSON.stringify((r as any).route_geometry, null, 2));
                  } else {
                    setGeoJsonText('');
                  }
                }}>
                  <SelectTrigger className="rounded-xl mb-3"><SelectValue placeholder="Select Route" /></SelectTrigger>
                  <SelectContent>
                    {routes.map(r => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name} {(r as any).route_geometry ? '✅' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>




                <Textarea
                  placeholder='GPX upload করুন অথবা paste করুন:&#10;GeoJSON: {"type":"LineString","coordinates":[[90.37,23.74],...]}&#10;Array: [[90.3742, 23.7461], [90.3655, 23.7745]]&#10;Per line: 90.3742, 23.7461'
                  value={geoJsonText}
                  onChange={e => setGeoJsonText(e.target.value)}
                  className="rounded-xl min-h-[120px] font-mono text-xs mb-3"
                />

                <div className="flex gap-2">
                  <Button 
                    onClick={saveRouteGeometry} 
                    disabled={geoSaving || !geoRouteId}
                    className="flex-1 gradient-primary text-primary-foreground rounded-xl"
                  >
                    {geoSaving ? 'Saving...' : '💾 Save Geometry'}
                  </Button>
                  {geoRouteId && (routes.find(r => r.id === geoRouteId) as any)?.route_geometry && (
                    <Button 
                      variant="outline"
                      onClick={() => clearRouteGeometry(geoRouteId)}
                      className="rounded-xl text-destructive"
                    >
                      Clear
                    </Button>
                  )}
                </div>

                {/* Show status for all routes */}
                <div className="mt-4 space-y-1">
                  {routes.map(r => (
                    <div key={r.id} className="flex items-center gap-2 text-xs">
                      <span className={`w-2 h-2 rounded-full ${(r as any).route_geometry ? 'bg-success' : 'bg-muted-foreground/30'}`} />
                      <span className="text-muted-foreground">{r.name}</span>
                      <span className="text-muted-foreground/60">
                        {(r as any).route_geometry ? `✅ ${(r as any).route_geometry?.coordinates?.length || 0} points` : '— using OSRM'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <StopMapEditor routes={routes} stops={stops} onStopsUpdated={fetchStops} />
            </motion.div>
          </TabsContent>

          {/* DRIVERS TAB */}
          <TabsContent value="drivers">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
              {/* Add New Driver Info */}
              <div className="glass-card p-3 sm:p-5">
                <h3 className="font-bold text-foreground mb-3 text-sm sm:text-base flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-primary" /> নতুন ড্রাইভার যোগ করুন
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                  <Input placeholder="ড্রাইভারের নাম *" value={newDriverName} onChange={e => setNewDriverName(e.target.value)} className="rounded-xl" />
                  <Input placeholder="ফোন নম্বর" value={newDriverPhone} onChange={e => setNewDriverPhone(e.target.value)} className="rounded-xl" />
                  <Select value={newDriverBusId} onValueChange={setNewDriverBusId}>
                    <SelectTrigger className="rounded-xl"><SelectValue placeholder="বাস সিলেক্ট করুন" /></SelectTrigger>
                    <SelectContent>
                      {buses.map(b => <SelectItem key={b.id} value={b.id}>{b.bus_number}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Input placeholder="গাড়ির রেজিস্ট্রেশন নম্বর" value={newDriverVehicleReg} onChange={e => setNewDriverVehicleReg(e.target.value)} className="rounded-xl" />
                </div>
                <Button
                  onClick={async () => {
                    if (!newDriverName.trim()) { toast.error('ড্রাইভারের নাম দিন'); return; }
                    const { error } = await supabase.from('drivers').insert({
                      name: newDriverName.trim(),
                      phone: newDriverPhone.trim() || null,
                      bus_id: newDriverBusId || null,
                      vehicle_registration: newDriverVehicleReg.trim() || null,
                    } as any);
                    if (error) toast.error(error.message);
                    else {
                      toast.success('ড্রাইভার যোগ হয়েছে');
                      setNewDriverName(''); setNewDriverPhone(''); setNewDriverBusId(''); setNewDriverVehicleReg('');
                      fetchDriverInfoList();
                    }
                  }}
                  className="w-full gradient-primary text-primary-foreground rounded-xl"
                >
                  <Plus className="w-4 h-4 mr-2" /> ড্রাইভার যোগ করুন
                </Button>
              </div>

              {/* Driver List */}
              <div className="glass-card p-3 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-foreground text-sm sm:text-base flex items-center gap-2">
                    <Users className="w-4 h-4 text-primary" /> ড্রাইভার তালিকা ({driverInfoList.length})
                  </h3>
                </div>

                {/* Search */}
                {driverInfoList.length > 5 && (
                  <div className="relative mb-3">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                    <Input
                      placeholder="নাম, ফোন বা গাড়ির নম্বর খুঁজুন..."
                      value={driverSearchQuery}
                      onChange={e => setDriverSearchQuery(e.target.value)}
                      className="pl-9 h-8 text-xs rounded-xl"
                    />
                  </div>
                )}

                <div className="space-y-2 max-h-[60vh] overflow-y-auto">
                  {driverInfoList
                    .filter(d => {
                      if (!driverSearchQuery) return true;
                      const q = driverSearchQuery.toLowerCase();
                      return d.name?.toLowerCase().includes(q) ||
                        d.phone?.toLowerCase().includes(q) ||
                        d.vehicle_registration?.toLowerCase().includes(q) ||
                        (d.buses as any)?.bus_number?.toLowerCase().includes(q);
                    })
                    .map((driver: any) => {
                      const isEditing = editingDriverId === driver.id;
                      const assignedBus = (driver.buses as any)?.bus_number;
                      // Check if this driver's bus is live
                      const isLive = assignedBus && busLocations.some((loc: any) => loc.bus_id === driver.bus_id);

                      return (
                        <motion.div
                          key={driver.id}
                          layout
                          className={`p-3 rounded-xl border transition-all ${isLive ? 'bg-green-500/5 border-green-500/30' : 'bg-muted border-transparent'}`}
                        >
                          {isEditing ? (
                            <div className="space-y-2">
                              <Input value={editDriverName} onChange={e => setEditDriverName(e.target.value)} placeholder="নাম" className="h-8 text-sm rounded-lg" />
                              <Input value={editDriverPhone} onChange={e => setEditDriverPhone(e.target.value)} placeholder="ফোন" className="h-8 text-sm rounded-lg" />
                              <Select value={editDriverBusId} onValueChange={setEditDriverBusId}>
                                <SelectTrigger className="h-8 text-sm rounded-lg"><SelectValue placeholder="বাস" /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="">— None —</SelectItem>
                                  {buses.map(b => <SelectItem key={b.id} value={b.id}>{b.bus_number}</SelectItem>)}
                                </SelectContent>
                              </Select>
                              <Input value={editDriverVehicleReg} onChange={e => setEditDriverVehicleReg(e.target.value)} placeholder="গাড়ির নম্বর" className="h-8 text-sm rounded-lg" />
                              <div className="flex gap-2">
                                <Button size="sm" className="flex-1 rounded-lg" onClick={async () => {
                                  const { error } = await supabase.from('drivers').update({
                                    name: editDriverName.trim(),
                                    phone: editDriverPhone.trim() || null,
                                    bus_id: editDriverBusId || null,
                                    vehicle_registration: editDriverVehicleReg.trim() || null,
                                  } as any).eq('id', driver.id);
                                  if (error) toast.error(error.message);
                                  else { toast.success('আপডেট হয়েছে'); setEditingDriverId(null); fetchDriverInfoList(); }
                                }}>
                                  <Save className="w-3.5 h-3.5 mr-1" /> সংরক্ষণ
                                </Button>
                                <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setEditingDriverId(null)}>
                                  <X className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start gap-3">
                              {/* Avatar */}
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isLive ? 'bg-green-500/20' : 'bg-primary/10'}`}>
                                <User className={`w-5 h-5 ${isLive ? 'text-green-500' : 'text-primary'}`} />
                                {isLive && (
                                  <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-semibold text-sm text-foreground">{driver.name}</p>
                                  {isLive && (
                                    <span className="text-[9px] font-bold text-green-500 bg-green-500/10 px-1.5 py-0.5 rounded-full">LIVE</span>
                                  )}
                                </div>
                                {driver.phone && (
                                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                                    <Phone className="w-3 h-3" /> {driver.phone}
                                  </p>
                                )}
                                <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                                  {assignedBus && (
                                    <p className="text-xs text-primary flex items-center gap-1">
                                      <Bus className="w-3 h-3" /> {assignedBus}
                                    </p>
                                  )}
                                  {driver.vehicle_registration && (
                                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                                      <Car className="w-3 h-3" /> {driver.vehicle_registration}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex gap-1 shrink-0">
                                <button
                                  onClick={() => {
                                    setEditingDriverId(driver.id);
                                    setEditDriverName(driver.name || '');
                                    setEditDriverPhone(driver.phone || '');
                                    setEditDriverBusId(driver.bus_id || '');
                                    setEditDriverVehicleReg(driver.vehicle_registration || '');
                                  }}
                                  className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={async () => {
                                    const { error } = await supabase.from('drivers').delete().eq('id', driver.id);
                                    if (error) toast.error(error.message);
                                    else { toast.success('ড্রাইভার মুছে ফেলা হয়েছে'); fetchDriverInfoList(); }
                                  }}
                                  className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </motion.div>
                      );
                    })}
                  {driverInfoList.length === 0 && (
                    <div className="text-center py-8">
                      <Users className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">কোনো ড্রাইভার যোগ করা হয়নি</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Driver Account Management (collapsed) */}
              <details className="glass-card rounded-xl overflow-hidden">
                <summary className="p-3 sm:p-4 cursor-pointer font-bold text-foreground text-sm flex items-center gap-2 hover:bg-muted/50 transition-colors">
                  <KeyRound className="w-4 h-4 text-primary" /> ড্রাইভার অ্যাকাউন্ট ম্যানেজমেন্ট
                </summary>
                <div className="p-3 sm:p-5 pt-0 space-y-4">
                  <div className="border-t border-border pt-3">
                    <h4 className="text-xs font-semibold text-muted-foreground mb-2">নতুন অ্যাকাউন্ট তৈরি</h4>
                    <div className="space-y-2">
                      <Input placeholder="Driver Name" value={driverName} onChange={e => setDriverName(e.target.value)} className="rounded-xl" />
                      <Input placeholder="Email" type="email" value={driverEmail} onChange={e => setDriverEmail(e.target.value)} className="rounded-xl" />
                      <Input placeholder="Password" type="password" value={driverPassword} onChange={e => setDriverPassword(e.target.value)} className="rounded-xl" />
                      <Button onClick={createDriver} className="w-full gradient-primary text-primary-foreground rounded-xl">
                        <UserPlus className="w-4 h-4 mr-2" /> Create Account
                      </Button>
                    </div>
                  </div>
                  {driverAccounts.length > 0 && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <p className="text-xs text-muted-foreground font-medium">বিদ্যমান অ্যাকাউন্ট</p>
                      {driverAccounts.map((d: any) => (
                        <div key={d.user_id} className="flex items-center gap-3 p-3 bg-muted rounded-xl">
                          <Users className="w-4 h-4 text-primary" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-foreground">{d.profiles?.full_name || d.profiles?.email || d.user_id}</p>
                            <p className="text-xs text-muted-foreground truncate">{d.profiles?.email}</p>
                          </div>
                          {resetDriverId === d.user_id ? (
                            <div className="flex items-center gap-1">
                              <Input type="text" placeholder="নতুন পাসওয়ার্ড" value={resetPassword} onChange={e => setResetPassword(e.target.value)} className="h-8 w-32 text-xs rounded-lg" />
                              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={resetDriverPasswordFn}><Check className="w-4 h-4 text-green-500" /></Button>
                              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setResetDriverId(null); setResetPassword(''); }}><X className="w-4 h-4 text-muted-foreground" /></Button>
                            </div>
                          ) : (
                            <>
                              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-primary" title="পাসওয়ার্ড রিসেট" onClick={() => setResetDriverId(d.user_id)}>
                                <KeyRound className="w-4 h-4" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-destructive" onClick={() => deleteDriver(d.user_id)}>
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </details>

              {/* Assign Driver to Bus section */}
              <div className="glass-card p-3 sm:p-5">
                <h3 className="font-bold text-foreground mb-3 sm:mb-4 text-sm sm:text-base">অ্যাকাউন্ট → বাস অ্যাসাইন</h3>
                <div className="space-y-2 mb-4">
                  <Select value={assignDriverId} onValueChange={setAssignDriverId}>
                    <SelectTrigger className="rounded-xl"><SelectValue placeholder="Select Driver Account" /></SelectTrigger>
                    <SelectContent>
                      {driverAccounts.map((d: any) => (
                        <SelectItem key={d.user_id} value={d.user_id}>
                          {d.profiles?.full_name || d.profiles?.email || d.user_id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={assignBusId} onValueChange={setAssignBusId}>
                    <SelectTrigger className="rounded-xl"><SelectValue placeholder="Select Bus" /></SelectTrigger>
                    <SelectContent>
                      {buses.map(b => <SelectItem key={b.id} value={b.id}>{b.bus_number}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={assignRouteId} onValueChange={setAssignRouteId}>
                    <SelectTrigger className="rounded-xl"><SelectValue placeholder="Select Route (optional)" /></SelectTrigger>
                    <SelectContent>
                      {routes.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button onClick={assignDriver} className="w-full gradient-success text-primary-foreground rounded-xl">
                    Assign Driver
                  </Button>
                </div>
                <div className="space-y-2">
                  {assignments.map((a: any) => (
                    <div key={a.id} className="flex items-center gap-3 p-3 bg-muted rounded-xl">
                      <Users className="w-5 h-5 text-primary" />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-foreground">{a.driver_name || 'Driver'}</p>
                        <p className="text-xs text-muted-foreground">{a.buses?.bus_number} • {a.routes?.name || 'No route'}</p>
                      </div>
                      <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-destructive" onClick={() => deleteAssignment(a.id)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </TabsContent>

          {/* ANNOUNCEMENTS TAB */}
          <TabsContent value="announce">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass-card p-3 sm:p-5">
              <h3 className="font-bold text-foreground mb-3 sm:mb-4 text-sm sm:text-base">Send Announcement</h3>
              <div className="space-y-2 mb-4">
                <Input placeholder="Title" value={announcementTitle} onChange={e => setAnnouncementTitle(e.target.value)} className="rounded-xl" />
                <textarea
                  placeholder="Message..."
                  value={announcementMsg}
                  onChange={e => setAnnouncementMsg(e.target.value)}
                  className="w-full p-3 rounded-xl border bg-background text-foreground text-sm min-h-[100px] resize-none"
                />
                <Button onClick={sendAnnouncement} className="w-full gradient-primary text-primary-foreground rounded-xl">
                  <Bell className="w-4 h-4 mr-2" /> Send Announcement
                </Button>
              </div>
              <div className="space-y-2 mt-4">
                {announcements.map((a: any) => (
                  <div key={a.id} className="flex items-start gap-3 p-3 bg-muted rounded-xl">
                    <div className="flex-1">
                      <p className="font-semibold text-sm text-foreground">{a.title}</p>
                      <p className="text-xs text-muted-foreground mt-1">{a.message}</p>
                      <p className="text-xs text-muted-foreground/60 mt-1">{new Date(a.created_at).toLocaleString()}</p>
                    </div>
                    <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-destructive shrink-0" onClick={() => deleteAnnouncement(a.id)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </motion.div>
          </TabsContent>

          {/* LIVE TAB */}
          <TabsContent value="live">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass-card p-3 sm:p-5">
              <h3 className="font-bold text-foreground mb-3 sm:mb-4 text-sm sm:text-base">Live Bus Tracking</h3>
              {busLocations.length === 0 ? (
                <div className="text-center py-8">
                  <Activity className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No buses currently tracking</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {busLocations.map((loc: any) => (
                    <div key={loc.id} className="flex items-center gap-3 p-3 bg-muted rounded-xl">
                      <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center">
                        <Bus className="w-5 h-5 text-primary-foreground" />
                      </div>
                      <div className="flex-1">
                        <p className="font-semibold text-sm text-foreground">{loc.buses?.bus_number || 'Bus'}</p>
                        <p className="text-xs text-muted-foreground">
                          {loc.routes?.name || 'কোনো রুট নেই'} • {loc.driver_name || 'Driver'} • {loc.seat_status}
                        </p>
                        <p className="text-xs text-muted-foreground/60">
                          {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
                        <p className="text-xs text-muted-foreground mt-1">
                          {new Date(loc.updated_at).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </TabsContent>

          {/* ADMINS TAB */}
          <TabsContent value="admins">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass-card p-3 sm:p-5">
              <h3 className="font-bold text-foreground text-sm sm:text-base mb-1">অ্যাডমিন ম্যানেজমেন্ট</h3>
              <p className="text-[10px] text-muted-foreground mb-4">{adminAccounts.length} জন অ্যাডমিন</p>

              {/* Create new admin */}
              <div className="rounded-xl border border-border bg-muted/30 p-3 mb-4">
                <p className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5"><UserPlus className="w-3.5 h-3.5" /> নতুন অ্যাডমিন তৈরি করুন</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
                  <Input placeholder="নাম" value={newAdminName} onChange={e => setNewAdminName(e.target.value)} className="h-8 text-xs rounded-xl" />
                  <Input placeholder="ইমেইল" type="email" value={newAdminEmail} onChange={e => setNewAdminEmail(e.target.value)} className="h-8 text-xs rounded-xl" />
                  <Input placeholder="পাসওয়ার্ড" type="password" value={newAdminPassword} onChange={e => setNewAdminPassword(e.target.value)} className="h-8 text-xs rounded-xl" />
                </div>
                <Button size="sm" onClick={createAdminAccount} className="h-7 text-xs rounded-xl">
                  <Plus className="w-3 h-3 mr-1" /> অ্যাডমিন তৈরি করুন
                </Button>
              </div>

              {/* Admin list */}
              <div className="space-y-2">
                {adminAccounts.map((admin: any) => (
                  <div key={admin.user_id} className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-3">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${admin.role === 'super_admin' ? 'bg-amber-500/15' : 'bg-sky-500/15'}`}>
                        <Shield className={`w-4 h-4 ${admin.role === 'super_admin' ? 'text-amber-500' : 'text-sky-500'}`} />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-medium text-foreground">{admin.full_name}</p>
                          {admin.role === 'super_admin' && (
                            <span className="text-[9px] font-bold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded-full">SUPER</span>
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground">{admin.email}</p>
                      </div>
                    </div>
                    {admin.user_id === user?.id ? (
                      <span className="text-[10px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full">আপনি</span>
                    ) : admin.role === 'super_admin' ? (
                      <span className="text-[10px] text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full">সুরক্ষিত</span>
                    ) : (
                      <button
                        onClick={() => removeAdminRole(admin.user_id)}
                        className="text-muted-foreground hover:text-destructive transition-colors p-1.5 rounded-lg hover:bg-destructive/10"
                        title="অ্যাডমিন রোল সরান"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </motion.div>
          </TabsContent>

          {/* SUPPORT TAB */}
          <TabsContent value="support">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass-card p-3 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-bold text-foreground text-sm sm:text-base">Support Messages</h3>
                  <p className="text-[10px] text-muted-foreground">
                    {supportMessages.length} মেসেজ • {supportMessages.filter(m => !m.is_read).length} অপঠিত
                  </p>
                </div>
              </div>

              {supportMessages.length === 0 ? (
                <div className="text-center py-10">
                  <Headphones className="w-10 h-10 text-muted-foreground/30 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">কোনো support message নেই</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {supportMessages.map((msg: any) => (
                    <div key={msg.id} className={`rounded-xl border p-3 transition-colors ${msg.is_read ? 'bg-muted/30 border-border' : 'bg-primary/5 border-primary/20'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.is_read ? 'bg-muted' : 'bg-primary/10'}`}>
                            <Mail className={`w-4 h-4 ${msg.is_read ? 'text-muted-foreground' : 'text-primary'}`} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate">{msg.user_name || 'Unknown'}</p>
                            <p className="text-[10px] text-muted-foreground truncate">{msg.user_email}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {!msg.is_read && (
                            <button
                              onClick={() => markSupportRead(msg.id)}
                              className="w-7 h-7 rounded-lg bg-primary/10 hover:bg-primary/20 flex items-center justify-center transition-colors"
                              title="পঠিত হিসেবে চিহ্নিত করুন"
                            >
                              <CheckCheck className="w-3.5 h-3.5 text-primary" />
                            </button>
                          )}
                          <button
                            onClick={() => deleteSupportMessage(msg.id)}
                            className="w-7 h-7 rounded-lg bg-destructive/10 hover:bg-destructive/20 flex items-center justify-center transition-colors"
                            title="মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-destructive" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-foreground mt-2 whitespace-pre-wrap">{msg.message}</p>
                      <p className="text-[9px] text-muted-foreground mt-1.5">
                        {new Date(msg.created_at).toLocaleString('bn-BD')}
                      </p>

                      {/* Existing replies */}
                      {supportReplies.filter(r => r.message_id === msg.id).map((r: any) => (
                        <div key={r.id} className="mt-2 ml-4 pl-3 border-l-2 border-primary/30">
                          <div className="flex items-center gap-1.5">
                            <Shield className="w-3 h-3 text-primary" />
                            <span className="text-[10px] font-semibold text-primary">Admin Reply</span>
                            <span className="text-[9px] text-muted-foreground ml-auto">
                              {new Date(r.created_at).toLocaleString('bn-BD')}
                            </span>
                          </div>
                          <p className="text-xs text-foreground mt-1 whitespace-pre-wrap">{r.reply_text}</p>
                        </div>
                      ))}

                      {/* Reply button / input */}
                      {replyingToId === msg.id ? (
                        <div className="mt-2 flex gap-2">
                          <input
                            value={replyText}
                            onChange={e => setReplyText(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendReply(msg.id)}
                            placeholder="Reply লিখুন..."
                            className="flex-1 text-xs rounded-lg border border-input bg-background px-3 py-1.5 outline-none focus:ring-1 focus:ring-primary"
                            autoFocus
                          />
                          <button
                            onClick={() => sendReply(msg.id)}
                            disabled={replyingLoading || !replyText.trim()}
                            className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 disabled:opacity-50 transition-all"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { setReplyingToId(null); setReplyText(''); }}
                            className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center hover:bg-muted/80 transition-all"
                          >
                            <X className="w-3.5 h-3.5 text-muted-foreground" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setReplyingToId(msg.id); setReplyText(''); }}
                          className="mt-2 flex items-center gap-1.5 text-[10px] text-primary hover:text-primary/80 transition-colors"
                        >
                          <Reply className="w-3 h-3" /> Reply দিন
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </TabsContent>

        </Tabs>
      </div>

      {/* Credentials Dialog */}
      <Dialog open={!!createdCredentials} onOpenChange={(open) => !open && setCreatedCredentials(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-600">
              <Check className="w-5 h-5" /> ড্রাইভার অ্যাকাউন্ট তৈরি হয়েছে!
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">এই তথ্যগুলো সংরক্ষণ করুন — পরে আর দেখা যাবে না:</p>
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-md border p-3 bg-muted/50">
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground">ইমেইল</p>
                <p className="font-mono text-sm truncate">{createdCredentials?.email}</p>
              </div>
              <Button size="icon" variant="ghost" onClick={() => { navigator.clipboard.writeText(createdCredentials?.email || ''); toast.success('ইমেইল কপি হয়েছে'); }}>
                <Copy className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex items-center gap-2 rounded-md border p-3 bg-muted/50">
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground">পাসওয়ার্ড</p>
                <p className="font-mono text-sm truncate">{createdCredentials?.password}</p>
              </div>
              <Button size="icon" variant="ghost" onClick={() => { navigator.clipboard.writeText(createdCredentials?.password || ''); toast.success('পাসওয়ার্ড কপি হয়েছে'); }}>
                <Copy className="w-4 h-4" />
              </Button>
            </div>
            <Button className="w-full" variant="outline" onClick={() => {
              const text = `ইমেইল: ${createdCredentials?.email}\nপাসওয়ার্ড: ${createdCredentials?.password}`;
              navigator.clipboard.writeText(text);
              toast.success('সব তথ্য কপি হয়েছে');
            }}>
              <Copy className="w-4 h-4 mr-2" /> সব কপি করুন
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
