import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Authenticate the caller
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized: missing token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await authClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized: invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = claimsData.claims.sub;
    // Block anon-key calls: sub must be a real user ID
    if (!userId || typeof userId !== "string" || userId.length < 10) {
      return new Response(JSON.stringify({ error: "Unauthorized: user identity required" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Use service role for DB operations
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { bus_id, route_id, latitude, longitude, seat_status, driver_name, is_tracking, speed } = await req.json();

    if (!bus_id) throw new Error("bus_id is required");

    // Verify bus exists and is active
    const { data: bus } = await adminClient
      .from("buses")
      .select("id")
      .eq("id", bus_id)
      .eq("is_active", true)
      .maybeSingle();

    if (!bus) {
      return new Response(JSON.stringify({ error: "Invalid or inactive bus" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check if location record exists for this bus
    const { data: existing } = await adminClient
      .from("bus_locations")
      .select("id")
      .eq("bus_id", bus_id)
      .maybeSingle();

    const locationData = {
      bus_id,
      route_id: route_id || null,
      latitude: latitude ?? 0,
      longitude: longitude ?? 0,
      seat_status: seat_status || "unknown",
      driver_name: driver_name || null,
      is_tracking: is_tracking ?? true,
      speed: speed ?? 0,
      driver_id: userId,
    };

    if (existing) {
      const { error } = await adminClient
        .from("bus_locations")
        .update(locationData)
        .eq("id", existing.id);
      if (error) throw new Error(`Update failed: ${error.message}`);
    } else {
      const { error } = await adminClient
        .from("bus_locations")
        .insert(locationData);
      if (error) throw new Error(`Insert failed: ${error.message}`);
    }

    // Also log to tracking_logs
    if (is_tracking && latitude && longitude) {
      await adminClient.from("tracking_logs").insert({
        bus_id,
        latitude,
        longitude,
        seat_status: seat_status || null,
        speed: speed ?? 0,
        driver_id: userId,
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("update-bus-location error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
