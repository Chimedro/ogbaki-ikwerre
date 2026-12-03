-- Ogbaki-Ikwerre Version 2 Schema: Organizations, Meetings, Leadership History,
-- Community Projects & Contributions, Events RSVPs, and Language Audio
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Enhance Existing V2 Tables
-- ============================================================================

-- Organizations (Document 10 Part I & IV)
alter table if exists public.organizations
  add column if not exists description text,
  add column if not exists activity_status text not null default 'active',
  add column if not exists created_at timestamptz not null default now();

-- Positions / Leadership History (Document 10 Part IV & Document 13)
alter table if exists public.positions
  add column if not exists authority_category text not null default 'administrative',
  add column if not exists description text,
  add column if not exists start_date date,
  add column if not exists end_date date,
  add column if not exists is_active boolean not null default true;

-- Meetings (Document 10 Part I & II)
alter table if exists public.meetings
  add column if not exists meeting_type text not null default 'general_meeting',
  add column if not exists description text,
  add column if not exists host_name text,
  add column if not exists chairperson_name text,
  add column if not exists status text not null default 'scheduled',
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

-- Projects (Document 10 Part II & III)
alter table if exists public.projects
  add column if not exists project_category text not null default 'community_development',
  add column if not exists status text not null default 'active',
  add column if not exists collected_amount numeric not null default 0,
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

-- Language Entries (Document 11 §5 & Document 15 §29)
alter table if exists public.language_entries
  add column if not exists dialect text,
  add column if not exists example_sentence text,
  add column if not exists example_translation text,
  add column if not exists audio_url text;

-- ============================================================================
-- 2. New Version 2 Tables
-- ============================================================================

-- Organization Memberships
create table if not exists public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  role text not null default 'member',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  unique (organization_id, profile_id)
);

-- Meeting Agendas
create table if not exists public.meeting_agendas (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  title text not null,
  description text,
  position integer not null default 1,
  status text not null default 'pending',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Meeting Attendees & Representatives
create table if not exists public.meeting_attendees (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  attendance_type text not null default 'member', -- member | representative
  represented_node_id uuid references public.lineage_nodes(id) on delete set null,
  rsvp_status text not null default 'attending',
  created_at timestamptz not null default now(),
  unique (meeting_id, profile_id)
);

-- Meeting Minutes
create table if not exists public.meeting_minutes (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  summary text not null,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Meeting Decisions
create table if not exists public.meeting_decisions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  title text not null,
  decision text not null,
  status text not null default 'approved',
  linked_project_id uuid references public.projects(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Project Updates
create table if not exists public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  content text not null,
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Community Contributions / Levies (Privacy-Protected Financial Records)
create table if not exists public.contributions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  member_profile_id uuid references public.profiles(id) on delete set null,
  member_person_id uuid references public.people(id) on delete set null,
  amount numeric not null check (amount >= 0),
  purpose text not null,
  status text not null default 'pledged', -- pledged | paid | outstanding
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Event RSVPs
create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'going',
  created_at timestamptz not null default now(),
  unique (event_id, profile_id)
);

-- ============================================================================
-- 3. Row Level Security (RLS) for New V2 Tables & Update Policies
-- ============================================================================
alter table public.organization_memberships enable row level security;
alter table public.meeting_agendas enable row level security;
alter table public.meeting_attendees enable row level security;
alter table public.meeting_minutes enable row level security;
alter table public.meeting_decisions enable row level security;
alter table public.project_updates enable row level security;
alter table public.contributions enable row level security;
alter table public.event_rsvps enable row level security;

-- Allow admins/reviewers to update positions (e.g. ending a leadership term)
drop policy if exists "V2 admins update positions" on public.positions;
create policy "V2 admins update positions"
  on public.positions for update
  using (public.is_ogbaki_admin());

-- Allow admins/reviewers to update organizations & projects
drop policy if exists "V2 admins update organizations" on public.organizations;
create policy "V2 admins update organizations"
  on public.organizations for update
  using (public.is_ogbaki_admin());

drop policy if exists "V2 admins update projects" on public.projects;
create policy "V2 admins update projects"
  on public.projects for update
  using (public.is_ogbaki_admin());

drop policy if exists "V2 admins update meetings" on public.meetings;
create policy "V2 admins update meetings"
  on public.meetings for update
  using (public.is_ogbaki_admin());

-- Organization Memberships
drop policy if exists "V2 read org memberships" on public.organization_memberships;
create policy "V2 read org memberships"
  on public.organization_memberships for select using (true);

drop policy if exists "V2 join org" on public.organization_memberships;
create policy "V2 join org"
  on public.organization_memberships for insert
  with check (auth.uid() = profile_id);

drop policy if exists "V2 leave org" on public.organization_memberships;
create policy "V2 leave org"
  on public.organization_memberships for delete
  using (auth.uid() = profile_id or public.is_ogbaki_admin());

-- Meeting Agendas, Minutes, Decisions
drop policy if exists "V2 read meeting agendas" on public.meeting_agendas;
create policy "V2 read meeting agendas"
  on public.meeting_agendas for select using (true);

drop policy if exists "V2 manage meeting agendas" on public.meeting_agendas;
create policy "V2 manage meeting agendas"
  on public.meeting_agendas for all
  using (auth.uid() = created_by or public.is_ogbaki_admin())
  with check (auth.uid() = created_by or public.is_ogbaki_admin());

drop policy if exists "V2 read meeting minutes" on public.meeting_minutes;
create policy "V2 read meeting minutes"
  on public.meeting_minutes for select using (true);

drop policy if exists "V2 manage meeting minutes" on public.meeting_minutes;
create policy "V2 manage meeting minutes"
  on public.meeting_minutes for all
  using (public.is_ogbaki_admin())
  with check (public.is_ogbaki_admin());

drop policy if exists "V2 read meeting decisions" on public.meeting_decisions;
create policy "V2 read meeting decisions"
  on public.meeting_decisions for select using (true);

drop policy if exists "V2 manage meeting decisions" on public.meeting_decisions;
create policy "V2 manage meeting decisions"
  on public.meeting_decisions for all
  using (public.is_ogbaki_admin())
  with check (public.is_ogbaki_admin());

-- Meeting Attendees
drop policy if exists "V2 read meeting attendees" on public.meeting_attendees;
create policy "V2 read meeting attendees"
  on public.meeting_attendees for select using (true);

drop policy if exists "V2 rsvp meeting" on public.meeting_attendees;
create policy "V2 rsvp meeting"
  on public.meeting_attendees for insert
  with check (auth.uid() = profile_id);

drop policy if exists "V2 update own meeting rsvp" on public.meeting_attendees;
create policy "V2 update own meeting rsvp"
  on public.meeting_attendees for update
  using (auth.uid() = profile_id or public.is_ogbaki_admin());

drop policy if exists "V2 cancel meeting rsvp" on public.meeting_attendees;
create policy "V2 cancel meeting rsvp"
  on public.meeting_attendees for delete
  using (auth.uid() = profile_id or public.is_ogbaki_admin());

-- Project Updates
drop policy if exists "V2 read project updates" on public.project_updates;
create policy "V2 read project updates"
  on public.project_updates for select using (true);

drop policy if exists "V2 post project updates" on public.project_updates;
create policy "V2 post project updates"
  on public.project_updates for insert
  with check (public.is_ogbaki_admin());

-- Contributions (Private to contributor and authorized admins/treasurers)
drop policy if exists "V2 read own or admin contributions" on public.contributions;
create policy "V2 read own or admin contributions"
  on public.contributions for select
  using (auth.uid() = member_profile_id or public.is_ogbaki_admin());

drop policy if exists "V2 create own or admin contributions" on public.contributions;
create policy "V2 create own or admin contributions"
  on public.contributions for insert
  with check (auth.uid() = member_profile_id or public.is_ogbaki_admin());

drop policy if exists "V2 admin update contributions" on public.contributions;
create policy "V2 admin update contributions"
  on public.contributions for update
  using (public.is_ogbaki_admin());

-- Event RSVPs
drop policy if exists "V2 read event rsvps" on public.event_rsvps;
create policy "V2 read event rsvps"
  on public.event_rsvps for select using (true);

drop policy if exists "V2 insert event rsvp" on public.event_rsvps;
create policy "V2 insert event rsvp"
  on public.event_rsvps for insert
  with check (auth.uid() = profile_id);

drop policy if exists "V2 delete event rsvp" on public.event_rsvps;
create policy "V2 delete event rsvp"
  on public.event_rsvps for delete
  using (auth.uid() = profile_id);

-- ============================================================================
-- 4. Storage Bucket for Language Audio Recordings
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('audio', 'audio', true)
on conflict (id) do nothing;

drop policy if exists "Public read storage media" on storage.objects;
create policy "Public read storage media"
  on storage.objects for select
  using (bucket_id in ('artifacts', 'avatars', 'audio'));

drop policy if exists "Authenticated upload storage media" on storage.objects;
create policy "Authenticated upload storage media"
  on storage.objects for insert
  to authenticated
  with check (bucket_id in ('artifacts', 'avatars', 'audio'));
