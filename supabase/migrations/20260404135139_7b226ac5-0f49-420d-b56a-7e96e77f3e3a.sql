
-- 1. Restrict drivers SELECT to admin only
DROP POLICY IF EXISTS "Drivers viewable by authenticated" ON public.drivers;
CREATE POLICY "Drivers viewable by admins" ON public.drivers
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- 2. Tighten tracking_logs INSERT to require driver role
DROP POLICY IF EXISTS "Drivers can insert logs" ON public.tracking_logs;
CREATE POLICY "Drivers can insert logs" ON public.tracking_logs
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = driver_id AND has_role(auth.uid(), 'driver'::app_role));

-- 3. Tighten bus_locations INSERT to require driver role
DROP POLICY IF EXISTS "Drivers can insert locations" ON public.bus_locations;
CREATE POLICY "Drivers can insert locations" ON public.bus_locations
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = driver_id AND has_role(auth.uid(), 'driver'::app_role));

-- 4. Tighten bus_locations UPDATE to require driver role
DROP POLICY IF EXISTS "Drivers can update their locations" ON public.bus_locations;
CREATE POLICY "Drivers can update their locations" ON public.bus_locations
  FOR UPDATE TO authenticated
  USING (auth.uid() = driver_id AND has_role(auth.uid(), 'driver'::app_role));
