
-- 1. Fix profiles SELECT: only own profile or admin
DROP POLICY IF EXISTS "Profiles viewable by authenticated" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- 2. Fix drivers: change public SELECT to authenticated only
DROP POLICY IF EXISTS "Drivers viewable by all" ON public.drivers;
CREATE POLICY "Drivers viewable by authenticated" ON public.drivers
  FOR SELECT TO authenticated
  USING (true);

-- 3. Fix driver_assignments: change public SELECT to authenticated only
DROP POLICY IF EXISTS "Assignments viewable by all" ON public.driver_assignments;
CREATE POLICY "Assignments viewable by authenticated" ON public.driver_assignments
  FOR SELECT TO authenticated
  USING (true);

-- 4. Fix admins can manage drivers: change from public to authenticated
DROP POLICY IF EXISTS "Admins can manage drivers" ON public.drivers;
CREATE POLICY "Admins can manage drivers" ON public.drivers
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
