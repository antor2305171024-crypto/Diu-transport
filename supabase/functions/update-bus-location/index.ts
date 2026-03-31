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

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { bus_id, bus_password, route_id, latitude, longitude, seat_status, driver_name, is_tracking, speed } = await req.json();

    if (!bus_id) throw new Error("bus_id is required");
    if (!bus_password) throw new Error("bus_password is required");

    // Verify bus password server-side
    const { data: passwordValid, error: pwError } = await adminClient.rpc('verify_bus_password', {
      p_bus_id: bus_id,
      p_password: bus_password.trim(),
    });

    if (pwError || passwordValid !== true) {
      return new Response(JSON.stringify({ error: "Invalid bus password" }), {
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
      driver_id: null,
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
        driver_id: null,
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
