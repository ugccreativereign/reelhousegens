create table if not exists public.image_log (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  style text,
  created_at timestamptz not null default now()
);
alter table public.image_log enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='image_log' and policyname='own images read') then
    create policy "own images read" on public.image_log for select to authenticated using (user_id=auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='image_log' and policyname='own images insert') then
    create policy "own images insert" on public.image_log for insert to authenticated with check (user_id=auth.uid());
  end if;
end $$;
