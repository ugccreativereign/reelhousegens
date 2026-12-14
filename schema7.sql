-- Keep render credits under server control. Apply after the API functions that use
-- SUPABASE_SERVICE_ROLE_KEY have deployed.
begin;
grant select, insert, update on table public.renders to service_role;
revoke insert, update, delete on table public.renders from public, anon, authenticated;
drop policy if exists "own renders insert" on public.renders;
drop policy if exists "own renders update" on public.renders;
grant select on table public.renders to authenticated;
commit;
