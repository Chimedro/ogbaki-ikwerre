-- Ogbaki-Ikwerre Version 4 Schema: The Advanced Living Museum
-- Supports Video History, Audio Stories, Virtual Exhibitions, Digital Collections,
-- Historical Timelines, and Interactive Cultural Map metadata.
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Enhance Existing Artifacts & Stories Tables
-- ============================================================================

alter table if exists public.artifacts
  alter column file_url drop not null;

alter table if exists public.artifacts
  add column if not exists artifact_type text not null default 'photograph',
  add column if not exists era_label text,
  add column if not exists location_label text,
  add column if not exists rights_holder text,
  add column if not exists visibility text not null default 'public',
  add column if not exists external_media_url text;

alter table if exists public.stories
  add column if not exists audio_url text,
  add column if not exists speaker_name text,
  add column if not exists language_spoken text,
  add column if not exists recorded_year text,
  add column if not exists translation text;

-- ============================================================================
-- 2. Virtual Exhibitions & Digital Collections (Document 16 §29)
-- ============================================================================

create table if not exists public.exhibitions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text unique,
  subtitle text,
  description text not null,
  exhibition_type text not null default 'virtual_exhibition', -- virtual_exhibition | digital_collection
  cover_image_url text,
  era_span text,
  lineage_node_id uuid references public.lineage_nodes(id) on delete set null,
  curator_id uuid references public.profiles(id) on delete set null,
  is_featured boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.exhibition_items (
  id uuid primary key default gen_random_uuid(),
  exhibition_id uuid not null references public.exhibitions(id) on delete cascade,
  artifact_id uuid references public.artifacts(id) on delete cascade,
  story_id uuid references public.stories(id) on delete cascade,
  curator_note text,
  position integer not null default 1,
  created_at timestamptz not null default now(),
  constraint exhibition_item_has_target check (artifact_id is not null or story_id is not null)
);

-- ============================================================================
-- 3. Historical Timelines (Document 11 & Document 16 §29)
-- ============================================================================

create table if not exists public.timeline_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  year_label text not null,
  sort_year integer not null,
  era text not null default 'modern', -- ancestral_origins | pre_colonial | colonial_era | post_independence | modern
  summary text not null,
  lineage_node_id uuid references public.lineage_nodes(id) on delete set null,
  artifact_id uuid references public.artifacts(id) on delete set null,
  story_id uuid references public.stories(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  status text not null default 'published',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 4. Row Level Security (RLS) for V4 Tables
-- ============================================================================

alter table public.exhibitions enable row level security;
alter table public.exhibition_items enable row level security;
alter table public.timeline_events enable row level security;

-- Exhibitions
drop policy if exists "V4 read exhibitions" on public.exhibitions;
create policy "V4 read exhibitions"
  on public.exhibitions for select using (true);

drop policy if exists "V4 manage exhibitions" on public.exhibitions;
create policy "V4 manage exhibitions"
  on public.exhibitions for all
  using (public.is_ogbaki_admin() or auth.uid() = curator_id)
  with check (public.is_ogbaki_admin() or auth.uid() = curator_id);

-- Exhibition Items
drop policy if exists "V4 read exhibition items" on public.exhibition_items;
create policy "V4 read exhibition items"
  on public.exhibition_items for select using (true);

drop policy if exists "V4 manage exhibition items" on public.exhibition_items;
create policy "V4 manage exhibition items"
  on public.exhibition_items for all
  using (public.is_ogbaki_admin())
  with check (public.is_ogbaki_admin());

-- Timeline Events
drop policy if exists "V4 read timeline events" on public.timeline_events;
create policy "V4 read timeline events"
  on public.timeline_events for select using (true);

drop policy if exists "V4 insert timeline events" on public.timeline_events;
create policy "V4 insert timeline events"
  on public.timeline_events for insert
  with check (auth.uid() = created_by);

drop policy if exists "V4 update or delete timeline events" on public.timeline_events;
create policy "V4 update or delete timeline events"
  on public.timeline_events for update
  using (auth.uid() = created_by or public.is_ogbaki_admin());

drop policy if exists "V4 delete timeline events" on public.timeline_events;
create policy "V4 delete timeline events"
  on public.timeline_events for delete
  using (auth.uid() = created_by or public.is_ogbaki_admin());
