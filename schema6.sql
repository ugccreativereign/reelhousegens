-- Safe additive migration for one reservation per video request and capped quality make-goods.
alter table public.renders add column if not exists request_key uuid;
alter table public.renders add column if not exists attempt_count integer not null default 1;
create unique index if not exists renders_user_request_key_uq
  on public.renders(user_id, request_key) where request_key is not null;

drop function if exists public.reserve_render();
create or replace function public.reserve_render(p_request_key uuid)
returns table(render_id bigint, outcome text, render_status text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_balance bigint;
  v_id bigint;
  v_status text;
  v_attempt integer;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if p_request_key is null then raise exception 'request_key_required'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select r.id, r.status, r.attempt_count
    into v_id, v_status, v_attempt
    from public.renders r
   where r.user_id = v_user_id and r.request_key = p_request_key
   for update;

  if found then
    if v_status = 'failed' then
      if v_attempt >= 2 then
        return query select v_id, 'retry_limit_reached'::text, v_status;
        return;
      end if;
      update public.renders
         set status = 'submitting', shotstack_id = null, attempt_count = attempt_count + 1
       where id = v_id;
      return query select v_id, 'retry'::text, 'submitting'::text;
      return;
    end if;
    return query select v_id, 'already_started'::text, v_status;
    return;
  end if;

  select
    coalesce((select sum(g.credits) from public.credit_grants g where g.user_id = v_user_id), 0)
    - coalesce((select count(*) from public.renders r where r.user_id = v_user_id and r.status <> 'failed'), 0)
    into v_balance;

  if v_balance <= 0 then
    return query select null::bigint, 'no_credits'::text, null::text;
    return;
  end if;

  insert into public.renders(user_id, status, request_key, attempt_count)
  values (v_user_id, 'submitting', p_request_key, 1)
  returning id into v_id;

  return query select v_id, 'new'::text, 'submitting'::text;
end;
$$;

revoke all on function public.reserve_render(uuid) from public;
revoke all on function public.reserve_render(uuid) from anon;
grant execute on function public.reserve_render(uuid) to authenticated;

create table if not exists public.quality_make_good_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  render_id bigint not null references public.renders(id) on delete cascade,
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','denied')),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  unique (user_id, render_id)
);
alter table public.quality_make_good_requests enable row level security;
grant select, insert on public.quality_make_good_requests to authenticated;
grant usage, select on sequence public.quality_make_good_requests_id_seq to authenticated;

do $$
begin
  create policy quality_request_read_own on public.quality_make_good_requests
    for select to authenticated using (user_id = auth.uid());
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy quality_request_insert_own on public.quality_make_good_requests
    for insert to authenticated with check (user_id = auth.uid() and status = 'pending');
exception when duplicate_object then null;
end $$;

create or replace function public.approve_quality_make_good(p_request_id bigint)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_status text;
begin
  select q.user_id, q.status into v_user_id, v_status
    from public.quality_make_good_requests q
   where q.id = p_request_id
   for update;
  if not found then return 'not_found'; end if;
  if v_status <> 'pending' then return v_status; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  if exists (
    select 1 from public.credit_grants g
     where g.user_id = v_user_id
       and g.source = 'quality_make_good'
       and g.created_at > now() - interval '30 days'
  ) then
    update public.quality_make_good_requests
       set status = 'denied', reviewed_at = now(),
           review_note = 'One quality make-good is allowed per 30 days.'
     where id = p_request_id;
    return 'limit_reached';
  end if;

  insert into public.credit_grants(user_id, credits, source)
  values (v_user_id, 1, 'quality_make_good');

  update public.quality_make_good_requests
     set status = 'approved', reviewed_at = now(), review_note = 'One make-good credit granted.'
   where id = p_request_id;

  return 'approved';
end;
$$;

revoke all on function public.approve_quality_make_good(bigint) from public;
revoke all on function public.approve_quality_make_good(bigint) from anon;
revoke all on function public.approve_quality_make_good(bigint) from authenticated;
grant execute on function public.approve_quality_make_good(bigint) to service_role;
