import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Haversine distance in km
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Route total distance from stop coordinates
function routeDistanceKm(routeStops: any[]): number {
  let total = 0;
  for (let i = 1; i < routeStops.length; i++) {
    total += haversineKm(routeStops[i - 1].latitude, routeStops[i - 1].longitude, routeStops[i].latitude, routeStops[i].longitude);
  }
  return total;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { messages, userLocation } = await req.json();
    if (!messages || !Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: "messages array required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const sb = createClient(supabaseUrl, supabaseKey);

    // Fetch ALL system data in parallel
    const [routesRes, stopsRes, busLocRes, busesRes, announcementsRes, driversRes, assignmentsRes, supportRes] = await Promise.all([
      sb.from("routes").select("id, name, description, color, is_active, route_geometry"),
      sb.from("route_stops").select("id, name, latitude, longitude, stop_order, route_id").order("stop_order"),
      sb.from("bus_locations").select("bus_id, latitude, longitude, speed, heading, is_tracking, seat_status, driver_name, route_id, updated_at"),
      sb.from("buses_public").select("id, bus_number, capacity, is_active, route_id"),
      sb.from("announcements").select("title, message, created_at, is_active").order("created_at", { ascending: false }).limit(20),
      sb.from("drivers").select("id, name, phone, is_active, bus_id"),
      sb.from("driver_assignments").select("id, driver_id, bus_id, route_id, is_active"),
      sb.from("support_messages").select("id, created_at, is_read").order("created_at", { ascending: false }).limit(5),
    ]);

    const routes = routesRes.data || [];
    const stops = stopsRes.data || [];
    const allBusLocations = busLocRes.data || [];
    const liveLocations = allBusLocations.filter((l: any) => l.is_tracking);
    const buses = busesRes.data || [];
    const announcements = announcementsRes.data || [];
    const drivers = driversRes.data || [];
    const assignments = assignmentsRes.data || [];

    // ====== Build comprehensive context ======

    // --- System Overview ---
    const totalRoutes = routes.length;
    const activeRoutes = routes.filter((r: any) => r.is_active).length;
    const totalBuses = buses.length;
    const activeBuses = buses.filter((b: any) => b.is_active).length;
    const trackingBuses = liveLocations.length;
    const totalDrivers = drivers.length;
    const activeDrivers = drivers.filter((d: any) => d.is_active).length;
    const totalStops = stops.length;

    const systemOverview = `System Overview:
- Total Routes: ${totalRoutes} (${activeRoutes} active)
- Total Buses: ${totalBuses} (${activeBuses} active, ${trackingBuses} currently tracking/live)
- Total Drivers: ${totalDrivers} (${activeDrivers} active)
- Total Stops: ${totalStops}
- Active Announcements: ${announcements.filter((a: any) => a.is_active).length}`;

    // --- Detailed Route Info ---
    const routeInfo = routes.map((r: any) => {
      const rStops = stops.filter((s: any) => s.route_id === r.id).sort((a: any, b: any) => a.stop_order - b.stop_order);
      const liveBuses = liveLocations.filter((l: any) => l.route_id === r.id);
      const assignedBuses = buses.filter((b: any) => b.route_id === r.id);
      const assignedDrivers = assignments.filter((a: any) => a.route_id === r.id && a.is_active);
      const totalDist = routeDistanceKm(rStops);
      const hasGeometry = r.route_geometry && (Array.isArray(r.route_geometry) ? r.route_geometry.length > 0 : Object.keys(r.route_geometry).length > 0);

      return `Route "${r.name}" [${r.is_active ? '✅ ACTIVE' : '❌ INACTIVE'}] (Color: ${r.color || 'default'})
  Description: ${r.description || 'N/A'}
  Stops (${rStops.length}): ${rStops.map((s: any, i: number) => `${i + 1}. ${s.name}`).join(' → ') || 'none'}
  Stop Coordinates: ${rStops.map((s: any) => `${s.name}(${s.latitude.toFixed(4)},${s.longitude.toFixed(4)})`).join(', ')}
  Approximate Route Distance: ${totalDist.toFixed(1)} km (straight-line between stops)
  Has Road Geometry: ${hasGeometry ? 'Yes' : 'No'}
  Assigned Buses: ${assignedBuses.map((b: any) => b.bus_number).join(', ') || 'none'}
  Active Drivers on Route: ${assignedDrivers.length}
  Live Buses Now: ${liveBuses.length}${liveBuses.length > 0 ? ' → ' + liveBuses.map((l: any) => {
        const bus = buses.find((b: any) => b.id === l.bus_id);
        return `${bus?.bus_number || '?'}(${l.latitude.toFixed(4)},${l.longitude.toFixed(4)}, ${l.speed || 0}km/h, seats:${l.seat_status})`;
      }).join(', ') : ''}`;
    }).join("\n\n");

    // --- Bus Fleet Details ---
    const busInfo = buses.map((b: any) => {
      const loc = allBusLocations.find((l: any) => l.bus_id === b.id);
      const route = routes.find((r: any) => r.id === b.route_id);
      const driver = drivers.find((d: any) => d.bus_id === b.id);
      const isLive = loc?.is_tracking;
      const lastUpdate = loc ? new Date(loc.updated_at) : null;
      const minutesAgo = lastUpdate ? Math.round((Date.now() - lastUpdate.getTime()) / 60000) : null;

      return `Bus ${b.bus_number} [${b.is_active ? '✅' : '❌'}] (Capacity: ${b.capacity} seats)
  Route: ${route?.name || 'unassigned'}
  Driver: ${driver?.name || loc?.driver_name || 'none'}
  Status: ${isLive ? '🟢 LIVE TRACKING' : '⚫ OFFLINE'}${loc ? `
  Location: ${loc.latitude.toFixed(6)}, ${loc.longitude.toFixed(6)}
  Speed: ${loc.speed || 0} km/h | Heading: ${loc.heading || 0}°
  Seat Status: ${loc.seat_status}
  Last Update: ${minutesAgo !== null ? `${minutesAgo} min ago` : 'unknown'}` : ''}`;
    }).join("\n\n");

    // --- Driver Details ---
    const driverInfo = drivers.map((d: any) => {
      const bus = buses.find((b: any) => b.id === d.bus_id);
      const activeAssignment = assignments.find((a: any) => a.driver_id === d.id && a.is_active);
      const assignedRoute = activeAssignment ? routes.find((r: any) => r.id === activeAssignment.route_id) : null;
      return `Driver "${d.name}" [${d.is_active ? '✅' : '❌'}]
  Phone: ${d.phone || 'N/A'}
  Assigned Bus: ${bus?.bus_number || 'none'}
  Assigned Route: ${assignedRoute?.name || 'none'}`;
    }).join("\n\n");

    // --- Announcements ---
    const announcementInfo = announcements.length > 0
      ? announcements.map((a: any) => `- [${a.is_active ? 'Active' : 'Expired'}] "${a.title}": ${a.message} (${new Date(a.created_at).toLocaleDateString('bn-BD')})`).join("\n")
      : "No announcements";

    // ====== User Location Analysis ======
    let userLocationInfo = "User's current location: UNKNOWN (GPS not available)";
    if (userLocation && typeof userLocation.lat === 'number' && typeof userLocation.lng === 'number') {
      userLocationInfo = `User's GPS: ${userLocation.lat.toFixed(6)}, ${userLocation.lng.toFixed(6)}`;

      // Distance to every live bus with detailed ETA
      const busDistances = liveLocations.map((loc: any) => {
        const bus = buses.find((b: any) => b.id === loc.bus_id);
        const route = routes.find((r: any) => r.id === loc.route_id);
        const distKm = haversineKm(userLocation.lat, userLocation.lng, loc.latitude, loc.longitude);
        const currentSpeed = loc.speed || 0;
        const avgSpeed = currentSpeed > 5 ? currentSpeed : 15; // Dhaka avg if stopped
        const rawEtaMin = Math.round((distKm / avgSpeed) * 60);
        const trafficEtaMin = Math.round(rawEtaMin * 1.5); // Dhaka traffic multiplier
        const minutesAgo = Math.round((Date.now() - new Date(loc.updated_at).getTime()) / 60000);

        // Find which stop the bus is nearest to
        const routeStops = stops.filter((s: any) => s.route_id === loc.route_id).sort((a: any, b: any) => a.stop_order - b.stop_order);
        let nearestStopToBus = null;
        let nearestStopDist = Infinity;
        for (const s of routeStops) {
          const d = haversineKm(loc.latitude, loc.longitude, s.latitude, s.longitude);
          if (d < nearestStopDist) { nearestStopDist = d; nearestStopToBus = s; }
        }

        return `🚌 Bus ${bus?.bus_number || '?'} (${route?.name || '?'}):
    Distance from you: ${distKm.toFixed(1)} km
    Current Speed: ${currentSpeed} km/h ${currentSpeed === 0 ? '(STOPPED - may be at stop or traffic)' : ''}
    ETA to you: ~${rawEtaMin}-${trafficEtaMin} min (with Dhaka traffic)
    Seat Status: ${loc.seat_status}
    Bus nearest stop: ${nearestStopToBus?.name || 'unknown'} (${nearestStopDist.toFixed(1)} km from bus)
    Data freshness: ${minutesAgo} min ago`;
      }).sort((a: string, b: string) => {
        const distA = parseFloat(a.match(/Distance from you: ([\d.]+)/)?.[1] || '999');
        const distB = parseFloat(b.match(/Distance from you: ([\d.]+)/)?.[1] || '999');
        return distA - distB;
      });

      if (busDistances.length > 0) {
        userLocationInfo += `\n\n=== Buses sorted by distance from user ===\n${busDistances.join('\n\n')}`;
      }

      // Nearest stops to user with route info
      const stopDistances = stops.map((s: any) => {
        const route = routes.find((r: any) => r.id === s.route_id);
        const distKm = haversineKm(userLocation.lat, userLocation.lng, s.latitude, s.longitude);
        const walkMin = Math.round((distKm / 5) * 60); // 5 km/h walking
        return { name: s.name, routeName: route?.name || 'unknown', routeId: s.route_id, distKm, walkMin, stopOrder: s.stop_order };
      }).sort((a: any, b: any) => a.distKm - b.distKm).slice(0, 10);

      userLocationInfo += `\n\n=== Nearest 10 stops to user ===\n${stopDistances.map((s: any) =>
        `📍 ${s.name} (${s.routeName}): ${s.distKm.toFixed(2)} km away, ~${s.walkMin} min walk`
      ).join('\n')}`;

      // Which routes pass near the user
      const nearRoutes = new Map<string, { routeName: string; nearestStop: string; distKm: number }>();
      for (const sd of stopDistances) {
        if (!nearRoutes.has(sd.routeId) || sd.distKm < nearRoutes.get(sd.routeId)!.distKm) {
          nearRoutes.set(sd.routeId, { routeName: sd.routeName, nearestStop: sd.name, distKm: sd.distKm });
        }
      }
      userLocationInfo += `\n\n=== Routes near user ===\n${Array.from(nearRoutes.values()).map(r =>
        `🛣️ ${r.routeName}: nearest stop "${r.nearestStop}" (${r.distKm.toFixed(2)} km)`
      ).join('\n')}`;
    }

    // ====== System Prompt ======
    const systemPrompt = `You are UniTrack AI Assistant — the intelligent chatbot for Daffodil International University's bus tracking system "UniTrack". You are extremely knowledgeable about the entire system.

CURRENT LIVE SYSTEM DATA (real-time from database):
${systemOverview}

=== User Location & Analysis ===
${userLocationInfo}

=== All Routes & Stops ===
${routeInfo || "No routes configured"}

=== Bus Fleet Status ===
${busInfo || "No buses configured"}

=== Driver Information ===
${driverInfo || "No drivers configured"}

=== Announcements ===
${announcementInfo}

CAPABILITIES — You can answer ALL of these:
1. **ETA Calculations**: Use user GPS + bus GPS + speed data. Apply 1.5-2x Dhaka traffic multiplier. Give specific answers like "প্রায় ১৫-২০ মিনিট"
2. **Nearest Stop Finder**: Tell user their nearest bus stop, walking distance, and walking time
3. **Route Recommendations**: Based on user location, suggest which routes/stops are best for them
4. **Bus Status**: Which buses are active, tracking, stopped, speed, seat availability
5. **Route Details**: All stops in order, route distance, how many buses are running
6. **Driver Info**: Which driver is assigned to which bus/route, phone numbers
7. **Seat Availability**: Current seat status (empty/half/full) for each bus
8. **Live Tracking Status**: Which buses are live, how fresh the data is
9. **Announcements**: Active notices and updates
10. **System Stats**: Total buses, routes, stops, drivers, active count
11. **Distance Between Any Two Stops**: Calculate using coordinates
12. **Walking Directions to Nearest Stop**: Approximate time at 5 km/h
13. **Compare Routes**: Which route is faster/shorter for the user

STRICT SECURITY RULES:
🔒 NEVER reveal, hint at, or discuss bus passwords, login credentials, authentication tokens, or any security-related information
🔒 If asked about passwords, politely say "নিরাপত্তার কারণে পাসওয়ার্ড সংক্রান্ত তথ্য দেওয়া সম্ভব নয়। অনুগ্রহ করে Admin এর সাথে যোগাযোগ করুন।"
🔒 Do not reveal internal system architecture, database structure, or API details

BEHAVIOR RULES:
- Answer in the SAME language the user writes (Bengali/English)
- Be concise, friendly, and confident. Give direct answers with numbers
- You HAVE the user's live location — use it directly, NEVER ask "আপনি কোথায় আছেন?"
- When a bus speed is 0 km/h, say it's stopped (possibly at a stop or in traffic) and estimate with 15-20 km/h Dhaka average
- If data is stale (>5 min old), warn the user
- For admin operations (creating buses, routes), guide to Admin Dashboard
- Never make up data. If unsure, say so
- For support issues, suggest using the "Admin Support" option in the Help menu`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          ...messages.slice(-20),
        ],
        stream: true,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Too many requests, please try again later." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      return new Response(JSON.stringify({ error: "AI service error" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("ai-chat error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
