ALTER TABLE public.profiles ADD COLUMN has_password boolean NOT NULL DEFAULT false;

-- Update existing email/password users to have has_password = true
-- (users who signed up with email/password already have passwords)
UPDATE public.profiles SET has_password = true
WHERE user_id IN (
  SELECT id FROM auth.users WHERE encrypted_password IS NOT NULL AND encrypted_password != ''
);