-- Ogbaki-Ikwerre Enhancement #11: Youth, Celebs, Music & High-Income Skills Hub
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Youth Spotlights, Celebs, Musicians & High-Income Skill Leaders
-- ============================================================================
create table if not exists public.youth_spotlights (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  creator_name text not null,
  spotlight_type text not null default 'creator'
    check (spotlight_type in ('celeb', 'musician', 'creator', 'skill_leader', 'athlete', 'entrepreneur')),
  skill_guild text not null,
  headline text not null,
  bio text not null,
  media_url text,
  media_type text,
  external_url text,
  lineage_node_id uuid references public.lineage_nodes(id) on delete set null,
  is_featured boolean not null default false,
  submitted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists youth_spotlights_guild_idx
  on public.youth_spotlights (skill_guild, created_at desc);

alter table public.youth_spotlights enable row level security;

drop policy if exists "V11 read youth spotlights" on public.youth_spotlights;
create policy "V11 read youth spotlights"
  on public.youth_spotlights for select using (true);

drop policy if exists "V11 insert own youth spotlight" on public.youth_spotlights;
create policy "V11 insert own youth spotlight"
  on public.youth_spotlights for insert
  with check (auth.uid() = submitted_by);

drop policy if exists "V11 update own or admin youth spotlight" on public.youth_spotlights;
create policy "V11 update own or admin youth spotlight"
  on public.youth_spotlights for update
  using (auth.uid() = submitted_by or auth.uid() = profile_id or public.is_ogbaki_admin());

drop policy if exists "V11 delete own or admin youth spotlight" on public.youth_spotlights;
create policy "V11 delete own or admin youth spotlight"
  on public.youth_spotlights for delete
  using (auth.uid() = submitted_by or public.is_ogbaki_admin());

-- ============================================================================
-- 2. Community Cheers / Boosts on Spotlights
-- ============================================================================
create table if not exists public.youth_cheers (
  id uuid primary key default gen_random_uuid(),
  spotlight_id uuid not null references public.youth_spotlights(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (spotlight_id, profile_id)
);

alter table public.youth_cheers enable row level security;

drop policy if exists "V11 read youth cheers" on public.youth_cheers;
create policy "V11 read youth cheers"
  on public.youth_cheers for select using (true);

drop policy if exists "V11 insert own youth cheer" on public.youth_cheers;
create policy "V11 insert own youth cheer"
  on public.youth_cheers for insert
  with check (auth.uid() = profile_id);

drop policy if exists "V11 delete own youth cheer" on public.youth_cheers;
create policy "V11 delete own youth cheer"
  on public.youth_cheers for delete
  using (auth.uid() = profile_id);

-- ============================================================================
-- 3. Enable Realtime Updates
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.youth_spotlights;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.youth_cheers;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
