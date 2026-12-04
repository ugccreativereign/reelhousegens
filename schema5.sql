create table if not exists credit_grants(id bigint generated always as identity primary key,user_id uuid not null references auth.users(id) on delete cascade,credits int not null,source text,stripe_event text unique,created_at timestamptz default now());
alter table credit_grants enable row level security;
create policy "own grants read" on credit_grants for select to authenticated using (user_id=auth.uid());
create or replace function public.grant_free() returns trigger language plpgsql security definer set search_path=public as $$ begin insert into credit_grants(user_id,credits,source) values (new.id,3,'signup'); return new; end $$;
drop trigger if exists on_signup_grant on auth.users;
create trigger on_signup_grant after insert on auth.users for each row execute function public.grant_free();
insert into credit_grants(user_id,credits,source) select id,3,'backfill' from auth.users where id not in (select user_id from credit_grants);
create or replace function public.my_credits() returns int language sql security definer set search_path=public stable as $$
 select coalesce((select sum(credits) from credit_grants where user_id=auth.uid()),0)::int - coalesce((select count(*) from renders where user_id=auth.uid() and status<>'failed'),0)::int $$;
grant execute on function public.my_credits() to authenticated;

