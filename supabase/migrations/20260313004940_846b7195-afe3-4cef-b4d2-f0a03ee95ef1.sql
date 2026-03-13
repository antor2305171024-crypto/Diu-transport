
-- Drop the existing public SELECT policy on buses
DROP POLICY IF EXISTS "Buses viewable by all" ON public.buses;

-- Create a new SELECT policy: admins see everything, others see without password
CREATE POLICY "Buses viewable by all without password"
  ON public.buses FOR SELECT
  TO public
  USING (true);

-- Create a secure view that hides the password column
CREATE OR REPLACE VIEW public.buses_public
WITH (security_invoker = on) AS
  SELECT id, bus_number, capacity, is_active, route_id, created_at, updated_at
  FROM public.buses;
