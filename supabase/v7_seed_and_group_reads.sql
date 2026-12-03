-- Ogbaki-Ikwerre Enhancement #7: Group Chat Unread Tracking & Starter Cultural Showcase Seed
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Organization Group Chat Read Tracking
-- ============================================================================
create table if not exists public.organization_chat_reads (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (organization_id, profile_id)
);

alter table public.organization_chat_reads enable row level security;

drop policy if exists "V7 read own org chat reads" on public.organization_chat_reads;
create policy "V7 read own org chat reads"
  on public.organization_chat_reads for select
  using (auth.uid() = profile_id);

drop policy if exists "V7 upsert own org chat reads" on public.organization_chat_reads;
create policy "V7 upsert own org chat reads"
  on public.organization_chat_reads for insert
  with check (auth.uid() = profile_id);

drop policy if exists "V7 update own org chat reads" on public.organization_chat_reads;
create policy "V7 update own org chat reads"
  on public.organization_chat_reads for update
  using (auth.uid() = profile_id);

-- ============================================================================
-- 2. Starter Cultural Showcase Data (Non-Destructive / Idempotent)
-- Only inserts starter items if their titles/slugs do not already exist.
-- ============================================================================
do $$
declare
  v_iwhuruohna uuid;
  v_eliozu uuid;
  v_rumuchukwu uuid;
  v_worlu uuid;
begin
  select id into v_iwhuruohna from public.lineage_nodes where slug = 'iwhuruohna' limit 1;
  select id into v_eliozu from public.lineage_nodes where slug = 'eliozu' limit 1;
  select id into v_rumuchukwu from public.lineage_nodes where slug = 'rumuchukwu' limit 1;
  select id into v_worlu from public.lineage_nodes where slug = 'worlu' limit 1;

  -- Starter Virtual Exhibition
  if v_iwhuruohna is not null then
    insert into public.exhibitions (
      title,
      slug,
      subtitle,
      description,
      exhibition_type,
      era_span,
      lineage_node_id,
      is_featured
    )
    values (
      'The Living Roots of Iwhuruohna',
      'living-roots-of-iwhuruohna',
      'From Ancestral Foundations to Today''s Diaspora',
      'A foundational showcase tracing the Iwhuruohna cultural identity across clans, villages, families, and kitchens—preserving visual artifacts and elders'' voices for generations to come.',
      'virtual_exhibition',
      'Ancestral Origins – Present',
      v_iwhuruohna,
      true
    )
    on conflict (slug) do nothing;
  end if;

  -- Starter Historical Timeline Milestones
  if not exists (
    select 1 from public.timeline_events where title = 'Ancestral Origins of the Iwhuruohna People'
  ) then
    insert into public.timeline_events (
      title,
      year_label,
      sort_year,
      era,
      summary,
      lineage_node_id,
      status
    )
    values (
      'Ancestral Origins of the Iwhuruohna People',
      'Ancestral Era',
      1500,
      'ancestral_origins',
      'Foundational lineage memory tracing Iwhuruohna heritage through early ancestral clans and settlements including Obio, Akpor, Evo, and Oro-Esara.',
      v_iwhuruohna,
      'published'
    );
  end if;

  if not exists (
    select 1 from public.timeline_events where title = 'Launch of Ogbaki-Ikwerre Digital Homeland'
  ) then
    insert into public.timeline_events (
      title,
      year_label,
      sort_year,
      era,
      summary,
      lineage_node_id,
      status
    )
    values (
      'Launch of Ogbaki-Ikwerre Digital Homeland',
      '2026',
      2026,
      'modern',
      'Establishment of the Ogbaki-Ikwerre Living Museum, Lineage Road, Governance Hall, and Language House to unite homeland and diaspora generations.',
      v_iwhuruohna,
      'published'
    );
  end if;

  -- Starter Community Bodies (if not yet added)
  if v_worlu is not null and not exists (
    select 1 from public.organizations where name = 'Worlu Family Meeting'
  ) then
    insert into public.organizations (name, org_type, activity_status, description, lineage_node_id)
    values (
      'Worlu Family Meeting',
      'community_meeting',
      'active',
      'Rotating family gathering coordinating kinship unity, development, and welfare across Worlu households.',
      v_worlu
    );
  end if;

  if v_rumuchukwu is not null and not exists (
    select 1 from public.organizations where name = 'Rumuchukwu General Meeting'
  ) then
    insert into public.organizations (name, org_type, activity_status, description, lineage_node_id)
    values (
      'Rumuchukwu General Meeting',
      'community_meeting',
      'active',
      'Central community gathering uniting constituent families of Rumuchukwu.',
      v_rumuchukwu
    );
  end if;

  if v_eliozu is not null and not exists (
    select 1 from public.organizations where name = 'Eliozu Council of Chiefs'
  ) then
    insert into public.organizations (name, org_type, activity_status, description, lineage_node_id)
    values (
      'Eliozu Council of Chiefs',
      'council',
      'occasional',
      'Representative council of family chiefs and elders deliberating on Eliozu traditional stewardship.',
      v_eliozu
    );
  end if;
end $$;
