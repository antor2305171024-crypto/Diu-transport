
-- Add route_geometry column to store pre-computed GeoJSON LineString geometry
-- This allows storing exact Google Maps paths instead of relying on OSRM
ALTER TABLE public.routes ADD COLUMN route_geometry jsonb DEFAULT NULL;

-- Add comment for documentation
COMMENT ON COLUMN public.routes.route_geometry IS 'Pre-computed GeoJSON LineString geometry for exact route path rendering. When present, used instead of OSRM API.';
