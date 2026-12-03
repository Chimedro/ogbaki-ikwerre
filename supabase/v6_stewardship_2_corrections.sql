-- Ogbaki-Ikwerre Enhancement #4: Record Corrections & Revision History (Doc 11 §15)
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Ensure Stories Allow Curator / Author Updates for Verified Corrections
-- ============================================================================
drop policy if exists "Curators or authors update stories" on public.stories;
create policy "Curators or authors update stories"
  on public.stories for update
  using (auth.uid() = contributor_id or public.is_ogbaki_admin());

-- ============================================================================
-- 2. Record Corrections & Revision History Table
-- ============================================================================
create table if not exists public.record_corrections (
  id uuid primary key default gen_random_uuid(),
  record_type text not null check (record_type in ('person', 'story', 'artifact')),
  record_id uuid not null,
  record_title text not null,
  field_name text not null,
  field_label text not null,
  suggested_value text,
  explanation text not null,
  previous_snapshot text,
  submitted_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'applied', 'rejected')),
  reviewer_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists record_corrections_target_idx
  on public.record_corrections (record_type, record_id, created_at desc);

-- ============================================================================
-- 3. Row Level Security for Record Corrections
-- ============================================================================
alter table public.record_corrections enable row level security;

drop policy if exists "V6 read applied or own or reviewer corrections" on public.record_corrections;
create policy "V6 read applied or own or reviewer corrections"
  on public.record_corrections for select
  using (
    status = 'applied'
    or auth.uid() = submitted_by
    or public.is_ogbaki_admin()
  );

drop policy if exists "V6 submit own record correction" on public.record_corrections;
create policy "V6 submit own record correction"
  on public.record_corrections for insert
  with check (auth.uid() = submitted_by and status = 'pending');

drop policy if exists "V6 reviewers update record corrections" on public.record_corrections;
create policy "V6 reviewers update record corrections"
  on public.record_corrections for update
  using (public.is_ogbaki_admin());
