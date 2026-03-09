
-- Create drivers table for storing driver information
CREATE TABLE public.drivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  bus_id uuid REFERENCES public.buses(id) ON DELETE SET NULL,
  vehicle_registration text,
  photo_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Add RLS policies
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;

-- Everyone can view drivers
CREATE POLICY "Drivers viewable by all" ON public.drivers
  FOR SELECT USING (true);

-- Admins can manage drivers
CREATE POLICY "Admins can manage drivers" ON public.drivers
  FOR ALL USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- Add updated_at trigger
CREATE TRIGGER update_drivers_updated_at
  BEFORE UPDATE ON public.drivers
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
