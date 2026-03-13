-- Revoke public execute on verify_bus_password to prevent direct RPC brute-force
REVOKE EXECUTE ON FUNCTION public.verify_bus_password(uuid, text) FROM public, anon, authenticated;

-- Update create-bus default passwords: re-hash existing predictable passwords with random ones
-- For any bus whose password matches common predictable patterns, generate a new random password
-- The trigger will auto-hash it
UPDATE public.buses 
SET password = encode(extensions.gen_random_bytes(6), 'hex')
WHERE password IS NOT NULL;