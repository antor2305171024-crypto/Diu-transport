-- Add route_id column to buses table for admin-assigned routes
ALTER TABLE public.buses ADD COLUMN route_id uuid REFERENCES public.routes(id) ON DELETE SET NULL;

-- Create index for faster lookups
CREATE INDEX idx_buses_route_id ON public.buses(route_id);