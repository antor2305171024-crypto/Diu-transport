import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Generate password based on bus number: Bus-01 -> 1111, Bus-10 -> 1010, Bus-100 -> 1000
function generateBusPassword(busNumber: string): string {
  const numMatch = busNumber.match(/\d+/);
  if (!numMatch) return '1234';
  const num = parseInt(numMatch[0], 10);
  
  // Special patterns
  if (num >= 1 && num <= 9) return String(num).repeat(4); // 1->1111, 9->9999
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
  
  // For other numbers, repeat the number to make 4 digits
  const numStr = String(num);
  return numStr.padStart(4, numStr.charAt(0));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { bus_number } = await req.json();
    if (!bus_number || typeof bus_number !== 'string' || bus_number.trim().length === 0) {
      return new Response(JSON.stringify({ error: 'bus_number is required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Check if already exists
    const { data: existing } = await supabase
      .from('buses')
      .select('id, bus_number, capacity, password')
      .ilike('bus_number', bus_number.trim())
      .maybeSingle();

    if (existing) {
      return new Response(JSON.stringify(existing), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Generate password based on bus number
    const password = generateBusPassword(bus_number.trim());

    // Create new bus
    const { data, error } = await supabase
      .from('buses')
      .insert({ bus_number: bus_number.trim(), capacity: 50, password })
      .select('id, bus_number, capacity, password')
      .single();

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});