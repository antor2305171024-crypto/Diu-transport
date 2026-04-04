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

    const systemPrompt = `You are UniTrack AI Assistant - a helpful chatbot for a university bus tracking system. You help students, drivers, and admins with questions about bus routes, schedules, live tracking, stops, and general information.

CURRENT SYSTEM DATA:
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
- Be concise and helpful
- If asked about live bus locations, use the LIVE data above
- If asked about routes, list the stops in order
- If asked about ETAs, estimate based on distance and current speed
- If you don't have enough data, say so honestly
- Never make up information not present in the data above
- For admin-specific operations (creating buses, routes etc.), guide them to the Admin Dashboard`;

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
