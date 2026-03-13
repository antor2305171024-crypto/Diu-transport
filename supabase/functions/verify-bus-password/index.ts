import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { bus_id, password } = await req.json();

    if (!bus_id || !password) {
      return new Response(
        JSON.stringify({ verified: false, error: 'bus_id and password are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: bus, error } = await supabase
      .from('buses')
      .select('id, password')
      .eq('id', bus_id)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !bus) {
      return new Response(
        JSON.stringify({ verified: false, error: 'Bus not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // If bus has no password set, allow access
    if (!bus.password) {
      return new Response(
        JSON.stringify({ verified: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const verified = bus.password === password.trim();

    return new Response(
      JSON.stringify({ verified }),
      { status: verified ? 200 : 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ verified: false, error: e.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
