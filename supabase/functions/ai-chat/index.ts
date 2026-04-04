import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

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

    // Fetch system context from database
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const sb = createClient(supabaseUrl, supabaseKey);

    const [routesRes, stopsRes, busLocRes, busesRes, announcementsRes, driversRes] = await Promise.all([
      sb.from("routes").select("id, name, description, color, is_active"),
      sb.from("route_stops").select("id, name, latitude, longitude, stop_order, route_id").order("stop_order"),
      sb.from("bus_locations").select("bus_id, latitude, longitude, speed, heading, is_tracking, seat_status, driver_name, route_id, updated_at").eq("is_tracking", true),
      sb.from("buses_public").select("id, bus_number, capacity, is_active, route_id"),
      sb.from("announcements").select("title, message, created_at").eq("is_active", true).order("created_at", { ascending: false }).limit(10),
      sb.from("drivers").select("id, name, phone, is_active, bus_id"),
    ]);

    const routes = routesRes.data || [];
    const stops = stopsRes.data || [];
    const liveLocations = busLocRes.data || [];
    const buses = busesRes.data || [];
    const announcements = announcementsRes.data || [];
    const drivers = driversRes.data || [];

    // Build context
    const routeInfo = routes.map((r: any) => {
      const rStops = stops.filter((s: any) => s.route_id === r.id).sort((a: any, b: any) => a.stop_order - b.stop_order);
      const liveBuses = liveLocations.filter((l: any) => l.route_id === r.id);
      return `Route "${r.name}" (${r.is_active ? 'active' : 'inactive'}): ${r.description || 'no description'}
  Stops: ${rStops.map((s: any) => s.name).join(' → ') || 'none'}
  Live buses on route: ${liveBuses.length}`;
    }).join("\n\n");

    const busInfo = buses.map((b: any) => {
      const loc = liveLocations.find((l: any) => l.bus_id === b.id);
      const route = routes.find((r: any) => r.id === b.route_id);
      return `Bus ${b.bus_number} (capacity: ${b.capacity}): ${b.is_active ? 'active' : 'inactive'}, route: ${route?.name || 'unassigned'}${loc ? `, LIVE at ${loc.latitude.toFixed(4)},${loc.longitude.toFixed(4)}, speed: ${loc.speed || 0} km/h, seats: ${loc.seat_status}` : ', not tracking'}`;
    }).join("\n");

    const driverInfo = drivers.map((d: any) => {
      const bus = buses.find((b: any) => b.id === d.bus_id);
      return `Driver ${d.name}: ${d.is_active ? 'active' : 'inactive'}, phone: ${d.phone || 'N/A'}, bus: ${bus?.bus_number || 'unassigned'}`;
    }).join("\n");

    const announcementInfo = announcements.length > 0
      ? announcements.map((a: any) => `- ${a.title}: ${a.message}`).join("\n")
      : "No active announcements";

    // User location context
    let userLocationInfo = "User's current location: UNKNOWN (GPS not available or permission not granted)";
    if (userLocation && typeof userLocation.lat === 'number' && typeof userLocation.lng === 'number') {
      userLocationInfo = `User's current GPS location: ${userLocation.lat.toFixed(6)}, ${userLocation.lng.toFixed(6)}`;
      
      // Calculate distances from user to each live bus
      const busDistances = liveLocations.map((loc: any) => {
        const bus = buses.find((b: any) => b.id === loc.bus_id);
        const route = routes.find((r: any) => r.id === loc.route_id);
        const dLat = (loc.latitude - userLocation.lat) * Math.PI / 180;
        const dLon = (loc.longitude - userLocation.lng) * Math.PI / 180;
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) + 
                  Math.cos(userLocation.lat * Math.PI / 180) * Math.cos(loc.latitude * Math.PI / 180) *
                  Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        const distKm = 6371 * c;
        const speed = loc.speed || 20; // assume 20 km/h avg if stopped
        const etaMin = Math.round((distKm / speed) * 60);
        return `Bus ${bus?.bus_number || loc.bus_id} (${route?.name || 'unknown route'}): ~${distKm.toFixed(1)} km away, estimated ${etaMin} min (at ${speed} km/h)`;
      });
      
      if (busDistances.length > 0) {
        userLocationInfo += `\nDistances from user to active buses:\n${busDistances.join('\n')}`;
      }
      
      // Calculate distances from user to nearest stops
      const stopDistances = stops.map((s: any) => {
        const route = routes.find((r: any) => r.id === s.route_id);
        const dLat = (s.latitude - userLocation.lat) * Math.PI / 180;
        const dLon = (s.longitude - userLocation.lng) * Math.PI / 180;
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) + 
                  Math.cos(userLocation.lat * Math.PI / 180) * Math.cos(s.latitude * Math.PI / 180) *
                  Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        const distKm = 6371 * c;
        return { name: s.name, routeName: route?.name || 'unknown', distKm };
      }).sort((a: any, b: any) => a.distKm - b.distKm).slice(0, 5);
      
      userLocationInfo += `\nNearest bus stops to user:\n${stopDistances.map((s: any) => `- ${s.name} (${s.routeName}): ${s.distKm.toFixed(2)} km`).join('\n')}`;
    }

    const systemPrompt = `You are UniTrack AI Assistant - a helpful chatbot for a university bus tracking system. You help students with questions about bus routes, live tracking, ETAs, and nearest stops.

CURRENT SYSTEM DATA:
=== User Location ===
${userLocationInfo}

=== Routes & Stops ===
${routeInfo || "No routes configured"}

=== Bus Fleet ===
${busInfo || "No buses configured"}

=== Drivers ===
${driverInfo || "No drivers configured"}

=== Announcements ===
${announcementInfo}

INSTRUCTIONS:
- Answer in the same language the user writes in (Bengali/Bangla or English)
- Be concise, friendly, and helpful
- IMPORTANT: You KNOW the user's live GPS location (if provided above). Use it to calculate approximate distances and ETAs WITHOUT asking them where they are.
- When asked about ETA or "koto somoy lagbe", calculate using the distance and speed data above. Give a clear approximate answer like "প্রায় ১৫-২০ মিনিট"
- Account for Dhaka traffic: multiply raw ETA by 1.5-2x for realistic estimates
- Tell the user which is their nearest stop and how far
- If bus is stopped (0 km/h), mention it might be at a stop or in traffic, and estimate based on average speed of 15-20 km/h in Dhaka
- If asked about routes, list the stops in order
- Never make up information not present in the data above
- For admin operations, guide them to Admin Dashboard`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          ...messages.slice(-20), // last 20 messages for context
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
