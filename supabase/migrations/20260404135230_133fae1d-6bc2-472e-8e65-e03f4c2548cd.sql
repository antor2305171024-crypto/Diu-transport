
-- Block non-admin INSERT on user_roles with a RESTRICTIVE policy
CREATE POLICY "Only admins can insert roles" ON public.user_roles
  AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
