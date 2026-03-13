DROP TRIGGER IF EXISTS hash_bus_password_trigger ON public.buses;
DROP TRIGGER IF EXISTS buses_hash_password ON public.buses;

-- Drop all triggers on buses table that use hash_bus_password function
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN
    SELECT tgname FROM pg_trigger
    WHERE tgrelid = 'public.buses'::regclass
      AND tgfoid = 'public.hash_bus_password'::regproc
  LOOP
    EXECUTE format('DROP TRIGGER %I ON public.buses', t.tgname);
  END LOOP;
END;
$$;

DROP FUNCTION IF EXISTS public.hash_bus_password();