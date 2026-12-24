CREATE OR REPLACE FUNCTION public.health_check()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT true;
$$;

-- Remove default privileges first, then allow only executing health_check().
REVOKE EXECUTE ON FUNCTION public.health_check() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.health_check() TO anon, authenticated;
