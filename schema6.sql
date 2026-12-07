-- Safe additive migration for render-credit reservations.
-- Apply after schema5.sql and the renders table migration.
create or replace function public.reserve_render()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_balance bigint;
  v_render_id bigint;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  -- Serialize reservations per user so two simultaneous requests cannot spend
  -- the same last credit.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select
    coalesce((select sum(g.credits) from public.credit_grants g where g.user_id = v_user_id), 0)
    - coalesce((select count(*) from public.renders r where r.user_id = v_user_id and r.status <> 'failed'), 0)
  into v_balance;

  if v_balance <= 0 then
    return null;
  end if;

  insert into public.renders(user_id, status)
  values (v_user_id, 'submitting')
  returning id into v_render_id;

  return v_render_id;
end;
$$;

revoke all on function public.reserve_render() from public;
grant execute on function public.reserve_render() to authenticated;
