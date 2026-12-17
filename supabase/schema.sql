-- Run this in Supabase SQL Editor.
-- This MVP intentionally has no authentication or per-player permissions, as requested.
create table if not exists public.adventures (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.adventures enable row level security;
-- Public access is intentional for this prototype: anyone with the adventure ID can read/write it.
drop policy if exists "Public can read adventures" on public.adventures;
create policy "Public can read adventures" on public.adventures for select to anon, authenticated using (true);
drop policy if exists "Public can create adventures" on public.adventures;
create policy "Public can create adventures" on public.adventures for insert to anon, authenticated with check (true);
drop policy if exists "Public can update adventures" on public.adventures;
create policy "Public can update adventures" on public.adventures for update to anon, authenticated using (true) with check (true);

alter publication supabase_realtime add table public.adventures;
