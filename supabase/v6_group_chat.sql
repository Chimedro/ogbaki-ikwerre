-- Ogbaki-Ikwerre Enhancement #5: Organization & Family Group Chat Rooms
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Helper Function: Verify Membership in Organization / Community Body
-- ============================================================================
create or replace function public.is_org_chat_member(org_id uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    uid is not null
    and (
      public.is_ogbaki_admin()
      or exists (
        select 1
        from public.organization_memberships om
        where om.organization_id = org_id
          and om.profile_id = uid
          and om.status = 'active'
      )
    );
$$;

-- ============================================================================
-- 2. Organization Group Messages Table
-- ============================================================================
create table if not exists public.organization_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text,
  attachment_url text,
  attachment_name text,
  attachment_type text, -- image | video | audio | document
  attachment_size integer,
  created_at timestamptz not null default now(),
  constraint organization_messages_has_payload check (
    (content is not null and length(trim(content)) > 0)
    or attachment_url is not null
  )
);

create index if not exists organization_messages_org_idx
  on public.organization_messages (organization_id, created_at asc);

-- ============================================================================
-- 3. Row Level Security for Organization Group Chats
-- ============================================================================
alter table public.organization_messages enable row level security;

drop policy if exists "V6 read org group messages" on public.organization_messages;
create policy "V6 read org group messages"
  on public.organization_messages for select
  using (public.is_org_chat_member(organization_id, auth.uid()));

drop policy if exists "V6 post org group messages" on public.organization_messages;
create policy "V6 post org group messages"
  on public.organization_messages for insert
  with check (
    auth.uid() = sender_id
    and public.is_org_chat_member(organization_id, auth.uid())
  );

drop policy if exists "V6 delete own or admin org group message" on public.organization_messages;
create policy "V6 delete own or admin org group message"
  on public.organization_messages for delete
  using (auth.uid() = sender_id or public.is_ogbaki_admin());

-- ============================================================================
-- 4. Enable Realtime Replication
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.organization_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
