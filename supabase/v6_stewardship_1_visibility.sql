-- Ogbaki-Ikwerre Enhancement #1: Strict Artifact Status & Visibility RLS
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Drop ALL Existing SELECT Policies on public.artifacts
-- (Prevents any permissive legacy USING (true) policy from leaking pending,
--  rejected, or members/community-restricted family artifacts.)
-- ============================================================================
do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'artifacts'
      and cmd = 'SELECT'
  loop
    execute format('drop policy if exists %I on public.artifacts', pol.policyname);
  end loop;
end $$;

-- ============================================================================
-- 2. Enforce Published Status + Public / Members / Community Visibility
-- ============================================================================
create policy "Ogbaki artifact status and visibility read"
  on public.artifacts for select
  using (
    auth.uid() = submitted_by
    or public.is_ogbaki_admin()
    or (
      status = 'published'
      and (
        coalesce(visibility, 'public') = 'public'
        or (visibility = 'members' and auth.uid() is not null)
        or (
          visibility = 'community'
          and auth.uid() is not null
          and (
            lineage_node_id is null
            or exists (
              select 1
              from public.person_lineage_memberships plm
              join public.people p on p.id = plm.person_id
              where p.profile_id = auth.uid()
                and plm.lineage_node_id = artifacts.lineage_node_id
                and plm.status = 'verified'
            )
          )
        )
      )
    )
  );
