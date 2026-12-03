-- Ogbaki-Ikwerre Enhancement #12: 1-Click Mentorship, Help/Skill Swap & Growth Badges
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Mentor Availability & Help Topics on Profiles
-- ============================================================================
alter table if exists public.profiles
  add column if not exists is_mentor boolean not null default false,
  add column if not exists mentor_topics text,
  add column if not exists open_to_help text;

-- ============================================================================
-- 2. Skill Guild Tagging on Opportunities
-- ============================================================================
alter table if exists public.opportunities
  add column if not exists skill_guild text;

-- ============================================================================
-- 3. Mentorship, Application & Help-Match Requests Table
-- ============================================================================
create table if not exists public.opportunity_requests (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid references public.opportunities(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  request_kind text not null default 'mentorship'
    check (request_kind in ('mentorship', 'apply', 'help_offer')),
  goal_message text not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'completed', 'declined')),
  mentor_reply text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists opportunity_requests_mentor_idx
  on public.opportunity_requests (mentor_id, status, created_at desc);

create index if not exists opportunity_requests_requester_idx
  on public.opportunity_requests (requester_id, status, created_at desc);

alter table public.opportunity_requests enable row level security;

drop policy if exists "V12 read own opportunity requests" on public.opportunity_requests;
create policy "V12 read own opportunity requests"
  on public.opportunity_requests for select
  using (
    auth.uid() = requester_id
    or auth.uid() = mentor_id
    or public.is_ogbaki_admin()
  );

drop policy if exists "V12 insert own opportunity requests" on public.opportunity_requests;
create policy "V12 insert own opportunity requests"
  on public.opportunity_requests for insert
  with check (auth.uid() = requester_id and auth.uid() <> mentor_id);

drop policy if exists "V12 update opportunity requests" on public.opportunity_requests;
create policy "V12 update opportunity requests"
  on public.opportunity_requests for update
  using (
    auth.uid() = mentor_id
    or auth.uid() = requester_id
    or public.is_ogbaki_admin()
  );

drop policy if exists "V12 delete own opportunity requests" on public.opportunity_requests;
create policy "V12 delete own opportunity requests"
  on public.opportunity_requests for delete
  using (
    auth.uid() = requester_id
    or auth.uid() = mentor_id
    or public.is_ogbaki_admin()
  );

do $$
begin
  alter publication supabase_realtime add table public.opportunity_requests;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
