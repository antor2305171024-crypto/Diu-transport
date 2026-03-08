
ALTER TABLE public.bus_locations ADD COLUMN IF NOT EXISTS route_id uuid REFERENCES public.routes(id);
ALTER TABLE public.bus_locations ADD COLUMN IF NOT EXISTS driver_name text;
