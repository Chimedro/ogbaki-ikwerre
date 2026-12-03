-- Ogbaki-Ikwerre Version 1 Schema Enhancements, RLS & Knowledge Map Seed
-- Paste and run this entire script in your Supabase Dashboard -> SQL Editor.
-- It is idempotent (safe to run more than once).

-- ============================================================================
-- 1. V1 Column Enhancements on Existing Tables
-- ============================================================================
alter table if exists public.profiles
  add column if not exists avatar_url text,
  add column if not exists role text not null default 'member',
  add column if not exists updated_at timestamptz not null default now();

alter table if exists public.people
  add column if not exists profile_id uuid references public.profiles(id) on delete set null,
  add column if not exists is_living boolean not null default true,
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

alter table if exists public.lineage_nodes
  add column if not exists slug text,
  add column if not exists description text;

create unique index if not exists lineage_nodes_slug_key
  on public.lineage_nodes (slug);

alter table if exists public.lineage_claims
  add column if not exists reason text,
  add column if not exists evidence jsonb,
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz;

alter table if exists public.artifacts
  add column if not exists status text not null default 'published';

-- ============================================================================
-- 2. Scoped Verification Authority Tables (Documents 13, 14, 22)
-- ============================================================================
create table if not exists public.authority_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.authority_assignments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  role_id uuid not null references public.authority_roles(id) on delete cascade,
  lineage_node_id uuid not null references public.lineage_nodes(id) on delete cascade,
  status text not null default 'active',
  start_date date,
  end_date date,
  created_at timestamptz not null default now()
);

insert into public.authority_roles (name, description)
values
  ('Family Head', 'Confirms family/kitchen membership and parent-child lineage'),
  ('Ojhor', 'Custodian of tradition for a family structure; confirms constituent kitchens'),
  ('Chief', 'Represents a family/lineage unit at broader community gatherings'),
  ('Traditional Ruler', 'Traditional ruler of a community; confirms constituent branches'),
  ('Curator', 'Reviews and curates Living Museum and oral history submissions'),
  ('Platform Administrator', 'Technical steward of the Ogbaki platform')
on conflict (name) do nothing;

-- ============================================================================
-- 3. Role Helper Function for RLS
-- ============================================================================
create or replace function public.is_ogbaki_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('admin', 'curator')
  )
  or exists (
    select 1
    from public.authority_assignments aa
    join public.authority_roles ar on ar.id = aa.role_id
    where aa.profile_id = auth.uid()
      and aa.status = 'active'
      and ar.name in ('Platform Administrator', 'Curator', 'Family Head', 'Ojhor', 'Chief', 'Traditional Ruler')
  );
$$;

-- ============================================================================
-- 4. Row Level Security (RLS) Policies for V1 Tables
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.people enable row level security;
alter table public.lineage_nodes enable row level security;
alter table public.person_relationships enable row level security;
alter table public.person_lineage_memberships enable row level security;
alter table public.lineage_claims enable row level security;
alter table public.artifacts enable row level security;
alter table public.stories enable row level security;
alter table public.authority_roles enable row level security;
alter table public.authority_assignments enable row level security;

-- Profiles
drop policy if exists "Public profiles read" on public.profiles;
create policy "Public profiles read"
  on public.profiles for select using (true);

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id and role = 'member');

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and (
      public.is_ogbaki_admin()
      or role = (select p.role from public.profiles p where p.id = auth.uid())
    )
  );

-- People
drop policy if exists "Public people read" on public.people;
create policy "Public people read"
  on public.people for select using (true);

drop policy if exists "Authenticated users create people" on public.people;
create policy "Authenticated users create people"
  on public.people for insert
  with check (auth.uid() = created_by);

drop policy if exists "Creators or admins update people" on public.people;
create policy "Creators or admins update people"
  on public.people for update
  using (auth.uid() = created_by or auth.uid() = profile_id or public.is_ogbaki_admin());

-- Lineage Nodes (official structure: public read, admin write)
drop policy if exists "Public lineage_nodes read" on public.lineage_nodes;
create policy "Public lineage_nodes read"
  on public.lineage_nodes for select using (true);

drop policy if exists "Admins manage lineage_nodes" on public.lineage_nodes;
create policy "Admins manage lineage_nodes"
  on public.lineage_nodes for all
  using (public.is_ogbaki_admin())
  with check (public.is_ogbaki_admin());

-- Person Relationships
drop policy if exists "Public relationships read" on public.person_relationships;
create policy "Public relationships read"
  on public.person_relationships for select using (true);

drop policy if exists "Authenticated users create relationships" on public.person_relationships;
create policy "Authenticated users create relationships"
  on public.person_relationships for insert
  with check (auth.uid() = created_by);

-- Person Lineage Memberships
drop policy if exists "Public memberships read" on public.person_lineage_memberships;
create policy "Public memberships read"
  on public.person_lineage_memberships for select using (true);

drop policy if exists "Reviewers manage memberships" on public.person_lineage_memberships;
create policy "Reviewers manage memberships"
  on public.person_lineage_memberships for all
  using (public.is_ogbaki_admin())
  with check (public.is_ogbaki_admin());

-- Lineage Claims
drop policy if exists "Claimants and reviewers read claims" on public.lineage_claims;
create policy "Claimants and reviewers read claims"
  on public.lineage_claims for select
  using (auth.uid() = submitted_by or public.is_ogbaki_admin());

drop policy if exists "Users submit own claims" on public.lineage_claims;
create policy "Users submit own claims"
  on public.lineage_claims for insert
  with check (auth.uid() = submitted_by);

drop policy if exists "Reviewers update claims" on public.lineage_claims;
create policy "Reviewers update claims"
  on public.lineage_claims for update
  using (public.is_ogbaki_admin());

-- Artifacts (Living Museum)
drop policy if exists "Published or own artifacts read" on public.artifacts;
create policy "Published or own artifacts read"
  on public.artifacts for select
  using (status = 'published' or auth.uid() = submitted_by or public.is_ogbaki_admin());

drop policy if exists "Authenticated users upload artifacts" on public.artifacts;
create policy "Authenticated users upload artifacts"
  on public.artifacts for insert
  with check (auth.uid() = submitted_by);

drop policy if exists "Reviewers or owners update artifacts" on public.artifacts;
create policy "Reviewers or owners update artifacts"
  on public.artifacts for update
  using (auth.uid() = submitted_by or public.is_ogbaki_admin());

-- Stories
drop policy if exists "Public stories read" on public.stories;
create policy "Public stories read"
  on public.stories for select using (true);

drop policy if exists "Authenticated users create stories" on public.stories;
create policy "Authenticated users create stories"
  on public.stories for insert
  with check (auth.uid() = contributor_id);

-- Authority Tables
drop policy if exists "Public read authority roles" on public.authority_roles;
create policy "Public read authority roles"
  on public.authority_roles for select using (true);

drop policy if exists "Public read authority assignments" on public.authority_assignments;
create policy "Public read authority assignments"
  on public.authority_assignments for select using (true);

drop policy if exists "Admins manage authority assignments" on public.authority_assignments;
create policy "Admins manage authority assignments"
  on public.authority_assignments for all
  using (public.is_ogbaki_admin())
  with check (public.is_ogbaki_admin());

-- ============================================================================
-- 5. Storage Buckets (avatars & artifacts)
-- ============================================================================
insert into storage.buckets (id, name, public)
values
  ('artifacts', 'artifacts', true),
  ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists "Public read storage media" on storage.objects;
create policy "Public read storage media"
  on storage.objects for select
  using (bucket_id in ('artifacts', 'avatars'));

drop policy if exists "Authenticated upload storage media" on storage.objects;
create policy "Authenticated upload storage media"
  on storage.objects for insert
  to authenticated
  with check (bucket_id in ('artifacts', 'avatars'));

-- ============================================================================
-- 6. Seed Foundational Iwhuruohna Knowledge Map (Document 8 & Document 23)
-- ============================================================================
do $$
declare
  v_iwhuruohna uuid;
  v_obio uuid;
  v_evo uuid;
  v_oro_esara uuid;
  v_oro_igwe uuid;
  v_eliozu uuid;
  v_rumuchukwu uuid;
  v_rumuawuromonike uuid;
  v_worlu uuid;
begin
  insert into public.lineage_nodes (name, slug, node_type, parent_id, description)
  values ('Iwhuruohna', 'iwhuruohna', 'nationality', null, 'The ancestral identity and homeland of the Ikwerre people.')
  on conflict (slug) do update set name = excluded.name
  returning id into v_iwhuruohna;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Obio', 'obio', 'constituent_clan', v_iwhuruohna)
  on conflict (slug) do update set parent_id = excluded.parent_id
  returning id into v_obio;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Akpor', 'akpor', 'constituent_clan', v_iwhuruohna)
  on conflict (slug) do nothing;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Evo', 'evo', 'sub_clan', v_obio)
  on conflict (slug) do update set parent_id = excluded.parent_id
  returning id into v_evo;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Apara', 'apara', 'sub_clan', v_obio)
  on conflict (slug) do nothing;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Oro-Esara', 'oro-esara', 'territorial_cluster', v_evo)
  on conflict (slug) do update set parent_id = excluded.parent_id
  returning id into v_oro_esara;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Oro-Igwe', 'oro-igwe', 'sub_cluster', v_oro_esara)
  on conflict (slug) do update set parent_id = excluded.parent_id
  returning id into v_oro_igwe;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Eliozu', 'eliozu', 'community', v_oro_igwe)
  on conflict (slug) do update set parent_id = excluded.parent_id
  returning id into v_eliozu;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Rumuchukwu', 'rumuchukwu', 'lineage_group', v_eliozu)
  on conflict (slug) do update set parent_id = excluded.parent_id
  returning id into v_rumuchukwu;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Rumuawuromonike', 'rumuawuromonike', 'lineage_group', v_rumuchukwu)
  on conflict (slug) do update set parent_id = excluded.parent_id
  returning id into v_rumuawuromonike;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Worlu', 'worlu', 'family', v_rumuawuromonike)
  on conflict (slug) do update set parent_id = excluded.parent_id
  returning id into v_worlu;

  insert into public.lineage_nodes (name, slug, node_type, parent_id)
  values ('Elenwo', 'elenwo', 'family', v_rumuawuromonike)
  on conflict (slug) do nothing;

  insert into public.lineage_nodes (name, slug, node_type, parent_id, description)
  values ('Rumu Adiele', 'rumu-adiele', 'kitchen', v_worlu, 'One of the Five Kitchens of Worlu.')
  on conflict (slug) do update set parent_id = excluded.parent_id;
end $$;

-- ============================================================================
-- 7. Promote Yourself to Admin (Run separately with your signup email)
-- ============================================================================
-- update public.profiles
-- set role = 'admin'
-- where id = (select id from auth.users where email = 'YOUR_EMAIL_HERE');
