-- Fix routes policies: drop restrictive, create permissive
DROP POLICY IF EXISTS "Admins can manage routes" ON public.routes;
DROP POLICY IF EXISTS "Routes viewable by all" ON public.routes;

CREATE POLICY "Routes viewable by all" ON public.routes FOR SELECT USING (true);
CREATE POLICY "Admins can manage routes" ON public.routes FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Fix route_stops policies
DROP POLICY IF EXISTS "Admins can manage stops" ON public.route_stops;
DROP POLICY IF EXISTS "Stops viewable by all" ON public.route_stops;

CREATE POLICY "Stops viewable by all" ON public.route_stops FOR SELECT USING (true);
CREATE POLICY "Admins can manage stops" ON public.route_stops FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Fix announcements policies
DROP POLICY IF EXISTS "Admins can manage announcements" ON public.announcements;
DROP POLICY IF EXISTS "Announcements viewable by all" ON public.announcements;

CREATE POLICY "Announcements viewable by all" ON public.announcements FOR SELECT USING (is_active = true);
CREATE POLICY "Admins can manage announcements" ON public.announcements FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Fix buses policies
DROP POLICY IF EXISTS "Admins can manage buses" ON public.buses;
DROP POLICY IF EXISTS "Buses viewable by all authenticated" ON public.buses;

CREATE POLICY "Buses viewable by all authenticated" ON public.buses FOR SELECT USING (true);
CREATE POLICY "Admins can manage buses" ON public.buses FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Fix bus_locations policies
DROP POLICY IF EXISTS "Admins can manage locations" ON public.bus_locations;
DROP POLICY IF EXISTS "Drivers can insert locations" ON public.bus_locations;
DROP POLICY IF EXISTS "Drivers can update their locations" ON public.bus_locations;
DROP POLICY IF EXISTS "Locations viewable by all authenticated" ON public.bus_locations;

CREATE POLICY "Locations viewable by all authenticated" ON public.bus_locations FOR SELECT USING (true);
CREATE POLICY "Admins can manage locations" ON public.bus_locations FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Drivers can insert locations" ON public.bus_locations FOR INSERT TO authenticated WITH CHECK (auth.uid() = driver_id);
CREATE POLICY "Drivers can update their locations" ON public.bus_locations FOR UPDATE TO authenticated USING (auth.uid() = driver_id);

-- Fix driver_assignments policies
DROP POLICY IF EXISTS "Admins can manage assignments" ON public.driver_assignments;
DROP POLICY IF EXISTS "Assignments viewable by all authenticated" ON public.driver_assignments;

CREATE POLICY "Assignments viewable by all authenticated" ON public.driver_assignments FOR SELECT USING (true);
CREATE POLICY "Admins can manage assignments" ON public.driver_assignments FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Fix user_roles policies
DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;

CREATE POLICY "Users can view own roles" ON public.user_roles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can manage roles" ON public.user_roles FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- Fix profiles policies
DROP POLICY IF EXISTS "Profiles viewable by authenticated" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;

CREATE POLICY "Profiles viewable by authenticated" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = user_id);

-- Fix tracking_logs policies
DROP POLICY IF EXISTS "Admins can view all logs" ON public.tracking_logs;
DROP POLICY IF EXISTS "Drivers can insert logs" ON public.tracking_logs;
DROP POLICY IF EXISTS "Drivers can view own logs" ON public.tracking_logs;

CREATE POLICY "Admins can view all logs" ON public.tracking_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Drivers can view own logs" ON public.tracking_logs FOR SELECT TO authenticated USING (auth.uid() = driver_id);
CREATE POLICY "Drivers can insert logs" ON public.tracking_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = driver_id);