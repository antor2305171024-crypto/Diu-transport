-- Drop the overly permissive public SELECT policy on buses
DROP POLICY IF EXISTS "Buses viewable by all without password" ON public.buses;

-- Only admins (authenticated) can SELECT from buses table (which has password column)
-- Public/anonymous users should use the buses_public view instead
CREATE POLICY "Buses viewable by authenticated only"
ON public.buses
FOR SELECT
TO authenticated
USING (true);