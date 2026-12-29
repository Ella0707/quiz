-- Новогодний баттл: схема Supabase для комнат и игроков
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  status text not null default 'lobby' check (status in ('lobby','question','reveal','finished')),
  question_index integer not null default -1,
  tone text not null default 'clean' check (tone in ('clean','spicy')),
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 18),
  score integer not null default 0,
  answer jsonb,
  created_at timestamptz not null default now()
);

create index if not exists players_room_id_idx on public.players(room_id);

alter table public.rooms enable row level security;
alter table public.players enable row level security;

-- MVP для частной дружеской игры: доступ анонимных посетителей.
-- Не храните здесь чувствительные данные. Для публичного запуска стоит заменить
-- широкие политики на RPC с проверкой прав ведущего и участника.
drop policy if exists "rooms public read" on public.rooms;
create policy "rooms public read" on public.rooms for select to anon using (true);
drop policy if exists "rooms public create" on public.rooms;
create policy "rooms public create" on public.rooms for insert to anon with check (true);
drop policy if exists "rooms public update" on public.rooms;
create policy "rooms public update" on public.rooms for update to anon using (true) with check (true);

drop policy if exists "players public read" on public.players;
create policy "players public read" on public.players for select to anon using (true);
drop policy if exists "players public create" on public.players;
create policy "players public create" on public.players for insert to anon with check (true);
drop policy if exists "players public update" on public.players;
create policy "players public update" on public.players for update to anon using (true) with check (true);

do $
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='rooms') then
    alter publication supabase_realtime add table public.rooms;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='players') then
    alter publication supabase_realtime add table public.players;
  end if;
end
$;


-- SQL privileges are separate from RLS policies; grant the anon role
-- the table operations used by the browser client.
grant usage on schema public to anon, authenticated;
grant select, insert, update on public.rooms to anon, authenticated;
grant select, insert, update on public.players to anon, authenticated;
