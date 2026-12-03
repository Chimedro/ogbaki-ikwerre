-- Ogbaki-Ikwerre Enhancement #9: Family-Only Live Meeting Streaming & Virtual Room
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Strictly blocks outside guests: only verified members of that family/lineage (and platform admins) can access.

-- ============================================================================
-- 1. Strict Family Meeting Access & Host Authorization Helpers
-- ============================================================================
create or replace function public.can_access_family_meeting(
  target_meeting_id uuid,
  uid uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with recursive
    target_org as (
      select o.id as organization_id, o.lineage_node_id
      from public.meetings m
      join public.organizations o on o.id = m.organization_id
      where m.id = target_meeting_id
    ),
    family_tree as (
      select ln.id
      from public.lineage_nodes ln
      join target_org t on ln.id = t.lineage_node_id
      union all
      select child.id
      from public.lineage_nodes child
      join family_tree ft on child.parent_id = ft.id
    )
  select
    uid is not null
    and exists (select 1 from target_org)
    and (
      -- Platform Administrators / Curators
      exists (
        select 1
        from public.profiles p
        where p.id = uid
          and p.role in ('admin', 'curator')
      )
      or exists (
        select 1
        from public.authority_assignments aa
        join public.authority_roles ar on ar.id = aa.role_id
        where aa.profile_id = uid
          and aa.status = 'active'
          and ar.name = 'Platform Administrator'
      )
      -- Verified member belonging to that specific family node or its constituent kitchens/branches
      or exists (
        select 1
        from public.people pe
        join public.person_lineage_memberships plm on plm.person_id = pe.id
        join family_tree ft on ft.id = plm.lineage_node_id
        where pe.profile_id = uid
          and plm.status = 'verified'
      )
      -- Scoped traditional authority specifically inside that family branch
      or exists (
        select 1
        from public.authority_assignments aa
        join family_tree ft on ft.id = aa.lineage_node_id
        where aa.profile_id = uid
          and aa.status = 'active'
      )
      -- Fallback only if the organization has no lineage_node_id attached
      or (
        (select lineage_node_id from target_org) is null
        and exists (
          select 1
          from public.organization_memberships om
          join target_org t on t.organization_id = om.organization_id
          where om.profile_id = uid
            and om.status = 'active'
        )
      )
    );
$$;

create or replace function public.can_host_family_meeting(
  target_meeting_id uuid,
  uid uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with recursive
    target_org as (
      select o.id as organization_id, o.lineage_node_id
      from public.meetings m
      join public.organizations o on o.id = m.organization_id
      where m.id = target_meeting_id
    ),
    family_tree as (
      select ln.id
      from public.lineage_nodes ln
      join target_org t on ln.id = t.lineage_node_id
      union all
      select child.id
      from public.lineage_nodes child
      join family_tree ft on child.parent_id = ft.id
    )
  select
    uid is not null
    and public.can_access_family_meeting(target_meeting_id, uid)
    and (
      exists (
        select 1
        from public.profiles p
        where p.id = uid
          and p.role in ('admin', 'curator')
      )
      or exists (
        select 1
        from public.authority_assignments aa
        join public.authority_roles ar on ar.id = aa.role_id
        where aa.profile_id = uid
          and aa.status = 'active'
          and ar.name = 'Platform Administrator'
      )
      or exists (
        select 1
        from public.authority_assignments aa
        join family_tree ft on ft.id = aa.lineage_node_id
        where aa.profile_id = uid
          and aa.status = 'active'
      )
      or exists (
        select 1
        from public.organization_memberships om
        join target_org t on t.organization_id = om.organization_id
        where om.profile_id = uid
          and om.status = 'active'
          and om.role in ('chair', 'secretary', 'host', 'admin', 'elder')
      )
    );
$$;

-- ============================================================================
-- 2. Private Family Meeting Stream Room Table
-- ============================================================================
create table if not exists public.meeting_streams (
  meeting_id uuid primary key references public.meetings(id) on delete cascade,
  stream_mode text not null default 'built_in_room'
    check (stream_mode in ('built_in_room', 'external_link')),
  room_secret text not null default replace(gen_random_uuid()::text, '-', ''),
  stream_url text,
  stream_note text,
  is_live boolean not null default false,
  started_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.meeting_streams enable row level security;

drop policy if exists "V9 family members read private stream" on public.meeting_streams;
create policy "V9 family members read private stream"
  on public.meeting_streams for select
  using (public.can_access_family_meeting(meeting_id, auth.uid()));

drop policy if exists "V9 hosts insert private stream" on public.meeting_streams;
create policy "V9 hosts insert private stream"
  on public.meeting_streams for insert
  with check (public.can_host_family_meeting(meeting_id, auth.uid()));

drop policy if exists "V9 hosts update private stream" on public.meeting_streams;
create policy "V9 hosts update private stream"
  on public.meeting_streams for update
  using (public.can_host_family_meeting(meeting_id, auth.uid()));

drop policy if exists "V9 hosts delete private stream" on public.meeting_streams;
create policy "V9 hosts delete private stream"
  on public.meeting_streams for delete
  using (public.can_host_family_meeting(meeting_id, auth.uid()));

-- ============================================================================
-- 3. Enable Realtime Updates for Family Members Watching Meeting Page
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.meeting_streams;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
