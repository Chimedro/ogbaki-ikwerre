-- Ogbaki-Ikwerre Enhancement #8: Ikwerre Gradual Language Learning Academy
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Structured Guided Lessons Table
-- ============================================================================
create table if not exists public.language_lessons (
  id uuid primary key default gen_random_uuid(),
  level_number integer not null default 1 check (level_number between 1 and 5),
  lesson_order integer not null default 1 check (lesson_order >= 1),
  title text not null,
  summary text,
  lesson_body text not null,
  dialect_notes text,
  practice_prompt text,
  audio_url text,
  author_id uuid references public.profiles(id) on delete set null,
  status text not null default 'published' check (status in ('draft', 'published')),
  created_at timestamptz not null default now()
);

create index if not exists language_lessons_level_order_idx
  on public.language_lessons (level_number asc, lesson_order asc, created_at asc);

alter table public.language_lessons enable row level security;

drop policy if exists "V8 read published language lessons" on public.language_lessons;
create policy "V8 read published language lessons"
  on public.language_lessons for select
  using (
    status = 'published'
    or auth.uid() = author_id
    or public.is_ogbaki_admin()
  );

drop policy if exists "V8 insert own language lessons" on public.language_lessons;
create policy "V8 insert own language lessons"
  on public.language_lessons for insert
  with check (auth.uid() = author_id);

drop policy if exists "V8 update own or admin language lessons" on public.language_lessons;
create policy "V8 update own or admin language lessons"
  on public.language_lessons for update
  using (auth.uid() = author_id or public.is_ogbaki_admin());

drop policy if exists "V8 delete own or admin language lessons" on public.language_lessons;
create policy "V8 delete own or admin language lessons"
  on public.language_lessons for delete
  using (auth.uid() = author_id or public.is_ogbaki_admin());

-- ============================================================================
-- 2. Learner Progress Tracking (Flashcards & Lessons)
-- ============================================================================
create table if not exists public.language_progress (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  item_type text not null check (item_type in ('entry', 'lesson')),
  item_id uuid not null,
  mastery_level integer not null default 1 check (mastery_level between 1 and 2),
  updated_at timestamptz not null default now(),
  unique (profile_id, item_type, item_id)
);

create index if not exists language_progress_profile_idx
  on public.language_progress (profile_id, item_type);

alter table public.language_progress enable row level security;

drop policy if exists "V8 read own language progress" on public.language_progress;
create policy "V8 read own language progress"
  on public.language_progress for select
  using (auth.uid() = profile_id);

drop policy if exists "V8 insert own language progress" on public.language_progress;
create policy "V8 insert own language progress"
  on public.language_progress for insert
  with check (auth.uid() = profile_id);

drop policy if exists "V8 update own language progress" on public.language_progress;
create policy "V8 update own language progress"
  on public.language_progress for update
  using (auth.uid() = profile_id);

drop policy if exists "V8 delete own language progress" on public.language_progress;
create policy "V8 delete own language progress"
  on public.language_progress for delete
  using (auth.uid() = profile_id);

-- ============================================================================
-- 3. Starter Curriculum Study Guides (Idempotent)
-- ============================================================================
insert into public.language_lessons (
  level_number,
  lesson_order,
  title,
  summary,
  lesson_body,
  dialect_notes,
  practice_prompt,
  status
)
select
  1,
  1,
  'How Ikwerre Sounds, Tone & Greetings Work',
  'Start here before practicing greeting recordings across Obio, Akpor, Evo, and Oro-Esara.',
  'Like many Igboid languages, Ikwerre relies on tonal pitch (high, low, and downstep tones) to distinguish meaning. When listening to elder recordings in Level 1, pay close attention to vowel harmony and rising or falling pitch—not just the written letters. Repeat each greeting aloud three times right after playing the recording.',
  'Pronunciation and greeting phrases can vary subtly across Ikwerre clans and villages (for example Obio, Akpor, Evo, or Elele). Use the Dialect tag on cards to note which community pronunciation you are practicing.',
  'Switch to the Flashcards tab in Level 1, listen to each greeting recording, and speak it aloud before revealing the English meaning.',
  'published'
where not exists (
  select 1 from public.language_lessons
  where title = 'How Ikwerre Sounds, Tone & Greetings Work'
);

insert into public.language_lessons (
  level_number,
  lesson_order,
  title,
  summary,
  lesson_body,
  dialect_notes,
  practice_prompt,
  status
)
select
  3,
  1,
  'Understanding Proverbs (Ilu) in Community Speech',
  'How elders share proverbs during household gatherings, reconciliation, and storytelling.',
  'In Iwhuruohna gatherings, proverbs (Ilu) carry layered wisdom rather than literal dictionary meanings alone. Learn the imagery inside each proverb alongside the situation where elders use it—whether welcoming guests, advising youth, or settling disputes.',
  'Compare proverbs across dialects and link related oral histories in Stories so younger diaspora learners understand the cultural context.',
  'Listen to or read one proverb card in Level 3, then explain in your own words when you might hear an elder share it.',
  'published'
where not exists (
  select 1 from public.language_lessons
  where title = 'Understanding Proverbs (Ilu) in Community Speech'
);
