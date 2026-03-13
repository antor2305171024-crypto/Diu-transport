import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Generate password based on bus number: Bus-01 -> 1111, Bus-10 -> 1010
// Note: the DB trigger will auto-hash this before storing
function generateBusPassword(busNumber: string): string {
  const numMatch = busNumber.match(/\d+/);
  if (!numMatch) return '1234';
  const num = parseInt(numMatch[0], 10);
  
  if (num >= 1 && num <= 9) return String(num).repeat(4);
  if (num === 10) return '1010';
  if (num === 20) return '2020';
  if (num === 30) return '3030';
  if (num === 40) return '4040';
  if (num === 50) return '5050';
  if (num === 60) return '6060';
  if (num === 70) return '7070';
  if (num === 80) return '8080';
  if (num === 90) return '9090';
  if (num === 100) return '1000';
  
  const numStr = String(num);
  return numStr.padStart(4, numStr.charAt(0));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Require authentication - only admins can create buses
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const token = authHeader.replace('Bearer ', '');
    const { data: claimsData, error: claimsError } = await authClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims?.sub) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Verify admin role
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: roleData } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', claimsData.claims.sub)
      .eq('role', 'admin')
      .maybeSingle();

    if (!roleData) {
      return new Response(JSON.stringify({ error: 'Forbidden: admin role required' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { bus_number } = await req.json();
    if (!bus_number || typeof bus_number !== 'string' || bus_number.trim().length === 0) {
      return new Response(JSON.stringify({ error: 'bus_number is required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Check if already exists - never return password
    const { data: existing } = await adminClient
      .from('buses')
      .select('id, bus_number, capacity')
      .ilike('bus_number', bus_number.trim())
      .maybeSingle();

    if (existing) {
      return new Response(JSON.stringify(existing), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const password = generateBusPassword(bus_number.trim());

    const { data, error } = await adminClient
      .from('buses')
      .insert({ bus_number: bus_number.trim(), capacity: 50, password })
      .select('id, bus_number, capacity')
      .single();

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
