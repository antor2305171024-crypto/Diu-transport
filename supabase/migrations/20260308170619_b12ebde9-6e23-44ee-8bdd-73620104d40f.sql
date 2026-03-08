-- Drop the restrictive SELECT policy and recreate as permissive
DROP POLICY IF EXISTS "Locations viewable by all" ON public.bus_locations;
CREATE POLICY "Locations viewable by all"
  ON public.bus_locations
  FOR SELECT
  TO public
  USING (true);

-- Also fix buses, routes, route_stops, announcements SELECT policies to be permissive
DROP POLICY IF EXISTS "Buses viewable by all" ON public.buses;
CREATE POLICY "Buses viewable by all"
  ON public.buses
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "Routes viewable by all" ON public.routes;
CREATE POLICY "Routes viewable by all"
  ON public.routes
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "Stops viewable by all" ON public.route_stops;
CREATE POLICY "Stops viewable by all"
  ON public.route_stops
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "Announcements viewable by all" ON public.announcements;
CREATE POLICY "Announcements viewable by all"
  ON public.announcements
  FOR SELECT
  TO public
  USING (is_active = true);