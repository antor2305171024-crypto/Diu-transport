CREATE OR REPLACE FUNCTION public.verify_bus_password(p_bus_id uuid, p_password text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.buses
    WHERE id = p_bus_id
      AND is_active = true
      AND password IS NOT NULL
      AND password = p_password
  )
$$;