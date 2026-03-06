
-- Fix routes SELECT policy: drop restrictive, create permissive
DROP POLICY IF EXISTS "Routes viewable by all" ON public.routes;
CREATE POLICY "Routes viewable by all" ON public.routes FOR SELECT USING (true);

-- Fix route_stops SELECT policy
DROP POLICY IF EXISTS "Stops viewable by all" ON public.route_stops;
CREATE POLICY "Stops viewable by all" ON public.route_stops FOR SELECT USING (true);

-- Fix announcements SELECT policy
DROP POLICY IF EXISTS "Announcements viewable by all" ON public.announcements;
CREATE POLICY "Announcements viewable by all" ON public.announcements FOR SELECT USING (is_active = true);

-- Fix bus_locations SELECT policy
DROP POLICY IF EXISTS "Locations viewable by all authenticated" ON public.bus_locations;
CREATE POLICY "Locations viewable by all authenticated" ON public.bus_locations FOR SELECT USING (true);

-- Fix buses SELECT policy
DROP POLICY IF EXISTS "Buses viewable by all authenticated" ON public.buses;
CREATE POLICY "Buses viewable by all authenticated" ON public.buses FOR SELECT USING (true);

-- Fix driver_assignments SELECT policy
DROP POLICY IF EXISTS "Assignments viewable by all authenticated" ON public.driver_assignments;
CREATE POLICY "Assignments viewable by all authenticated" ON public.driver_assignments FOR SELECT USING (true);
