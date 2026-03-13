-- Restrict buses SELECT to admins only (password column protection)
DROP POLICY IF EXISTS "Buses viewable by authenticated only" ON public.buses;
CREATE POLICY "Buses viewable by admins only"
ON public.buses FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- Hash all existing plaintext passwords using pgcrypto from extensions schema
UPDATE public.buses 
SET password = extensions.crypt(password, extensions.gen_salt('bf'))
WHERE password IS NOT NULL 
AND password NOT LIKE '$2a$%' AND password NOT LIKE '$2b$%';

-- Create a function to verify bus password using bcrypt
CREATE OR REPLACE FUNCTION public.verify_bus_password(p_bus_id uuid, p_password text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.buses
    WHERE id = p_bus_id
      AND is_active = true
      AND password IS NOT NULL
      AND password = extensions.crypt(p_password, password)
  )
$$;

-- Create a trigger to auto-hash passwords on insert/update
CREATE OR REPLACE FUNCTION public.hash_bus_password()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.password IS NOT NULL AND NEW.password NOT LIKE '$2a$%' AND NEW.password NOT LIKE '$2b$%' THEN
    NEW.password := extensions.crypt(NEW.password, extensions.gen_salt('bf'));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS hash_bus_password_trigger ON public.buses;
CREATE TRIGGER hash_bus_password_trigger
BEFORE INSERT OR UPDATE OF password ON public.buses
FOR EACH ROW
EXECUTE FUNCTION public.hash_bus_password();