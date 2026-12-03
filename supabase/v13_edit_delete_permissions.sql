-- Ogbaki-Ikwerre Enhancement #13: Author Edit & Delete Permissions for Posts & Language Entries
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Allow Authors (and Admins) to Edit Their Town Square / Community Posts
-- ============================================================================
drop policy if exists "V13 update own or admin post" on public.posts;
create policy "V13 update own or admin post"
  on public.posts for update
  using (auth.uid() = author_id or public.is_ogbaki_admin())
  with check (auth.uid() = author_id or public.is_ogbaki_admin());

-- ============================================================================
-- 2. Allow Contributors (and Admins) to Edit & Delete Language House Entries
-- ============================================================================
drop policy if exists "V13 update own or admin language entry" on public.language_entries;
create policy "V13 update own or admin language entry"
  on public.language_entries for update
  using (auth.uid() = contributor_id or public.is_ogbaki_admin())
  with check (auth.uid() = contributor_id or public.is_ogbaki_admin());

drop policy if exists "V13 delete own or admin language entry" on public.language_entries;
create policy "V13 delete own or admin language entry"
  on public.language_entries for delete
  using (auth.uid() = contributor_id or public.is_ogbaki_admin());
