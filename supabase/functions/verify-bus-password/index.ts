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
    const { bus_id, bus_number, password } = await req.json();

    if ((!bus_id && !bus_number) || !password) {
      return new Response(
        JSON.stringify({ verified: false, error: 'bus_id or bus_number and password are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    let resolvedBusId = bus_id;
    let resolvedBusNumber: string | null = null;

    if (!resolvedBusId && bus_number) {
      const normalizedBusNumber = String(bus_number)
        .trim()
        .toLowerCase()
        .replace(/^bus\s*[- ]?/, '')
        .replace(/[-\s]/g, '')
        .replace(/^0+(\d+)$/, '$1');

      const { data: buses, error: busLookupError } = await adminClient
        .from('buses')
        .select('id, bus_number')
        .eq('is_active', true);

      if (busLookupError) {
        return new Response(
          JSON.stringify({ verified: false, error: 'Verification failed' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const matchedBus = buses?.find((bus) =>
        String(bus.bus_number)
          .trim()
          .toLowerCase()
          .replace(/^bus\s*[- ]?/, '')
          .replace(/[-\s]/g, '')
          .replace(/^0+(\d+)$/, '$1') === normalizedBusNumber
      );

      if (!matchedBus) {
        return new Response(
          JSON.stringify({ verified: false, error: 'Bus not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      resolvedBusId = matchedBus.id;
      resolvedBusNumber = matchedBus.bus_number;
    }

    if (!resolvedBusNumber && resolvedBusId) {
      const { data: busRecord } = await adminClient
        .from('buses')
        .select('bus_number')
        .eq('id', resolvedBusId)
        .maybeSingle();

      resolvedBusNumber = busRecord?.bus_number ?? null;
    }

    const { data: result, error: rpcError } = await adminClient.rpc('verify_bus_password', {
      p_bus_id: resolvedBusId,
      p_password: password.trim(),
    });

    if (rpcError) {
      return new Response(
        JSON.stringify({ verified: false, error: 'Verification failed' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const verified = result === true;

    return new Response(
      JSON.stringify({ verified, bus_id: verified ? resolvedBusId : null, bus_number: verified ? resolvedBusNumber : null }),
      { status: verified ? 200 : 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ verified: false, error: 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
