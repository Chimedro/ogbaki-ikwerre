import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import ArtifactThumbnail from "@/components/museum/ArtifactThumbnail";
import MemberAvatar from "@/components/ui/MemberAvatar";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";
import {
  unwrapRelation,
  type CulturalEvent,
  type Exhibition,
  type LanguageEntry,
  type Meeting,
  type Profile,
  type Project,
  type TimelineEvent,
  type WallPost,
} from "@/types/database";

const POST_TYPE_LABELS: Record<string, string> = {
  discussion: "Discussion",
  win: "Win 🏆",
  music_creative: "Music & Art 🎵",
  promo: "Skill / Hustle 🚀",
  help_offer: "Help & Offers 🤝",
  announcement: "Announcement",
  heritage_question: "Heritage Question",
  diaspora_greeting: "Diaspora Greeting",
  celebration: "Celebration",
};

const QUICK_DISTRICTS = [
  {
    href: "/explore",
    icon: "🌍",
    title: "Knowledge Map",
    subtitle: "Clans & towns",
    borderHover: "hover:border-blue-400",
    textHover: "group-hover:text-blue-700",
  },
  {
    href: "/roots",
    icon: "🌱",
    title: "Find My Roots",
    subtitle: "Search lineage",
    borderHover: "hover:border-green-400",
    textHover: "group-hover:text-green-700",
  },
  {
    href: "/feed",
    icon: "💬",
    title: "Town Square",
    subtitle: "Live community wall",
    borderHover: "hover:border-sky-400",
    textHover: "group-hover:text-sky-700",
  },
  {
    href: "/language",
    icon: "🗣️",
    title: "Language House",
    subtitle: "Words & audio",
    borderHover: "hover:border-amber-400",
    textHover: "group-hover:text-amber-700",
  },
  {
    href: "/museum",
    icon: "🏺",
    title: "Living Museum",
    subtitle: "Photos & videos",
    borderHover: "hover:border-orange-400",
    textHover: "group-hover:text-orange-700",
  },
  {
    href: "/messages",
    icon: "✉️",
    title: "Chat Rooms",
    subtitle: "DM & org halls",
    borderHover: "hover:border-purple-400",
    textHover: "group-hover:text-purple-700",
  },
];

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

async function HomeContent() {
  await connection();
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const [
    authRes,
    upcomingMeetingsRes,
    upcomingEventsRes,
    recentStoriesRes,
    recentArtifactsRes,
    recentPostsRes,
    featuredExhibitionRes,
    timelineRes,
    languageSpotlightRes,
    activeProjectsRes,
    recentProfilesRes,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("meetings")
      .select("id, title, meeting_date, location, organizations(name)")
      .gte("meeting_date", nowIso)
      .order("meeting_date", { ascending: true })
      .limit(3),
    supabase
      .from("events")
      .select("id, title, event_type, event_date, location, lineage_nodes(name)")
      .gte("event_date", nowIso)
      .order("event_date", { ascending: true })
      .limit(3),
    supabase
      .from("stories")
      .select("id, title, story_type, profiles(display_name)")
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("artifacts")
      .select("id, title, artifact_type, file_url, external_media_url")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(4),
    supabase
      .from("posts")
      .select(
        "id, lineage_node_id, author_id, title, post_type, content, media_url, media_type, media_name, promo_url, skill_tag, created_at, profiles(display_name, avatar_url, is_diaspora), lineage_nodes(name, slug)"
      )
      .order("created_at", { ascending: false })
      .limit(4),
    supabase
      .from("exhibitions")
      .select(
        "id, title, subtitle, description, exhibition_type, era_span, is_featured, lineage_nodes(name)"
      )
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("timeline_events")
      .select("id, title, year_label, era, summary, lineage_nodes(name)")
      .eq("status", "published")
      .order("sort_year", { ascending: false })
      .limit(2),
    supabase
      .from("language_entries")
      .select(
        "id, word, meaning, category, pronunciation, dialect, example_sentence, example_translation, audio_url"
      )
      .order("created_at", { ascending: false })
      .limit(12),
    supabase
      .from("projects")
      .select(
        "id, title, project_category, status, target_amount, collected_amount, organizations(name)"
      )
      .order("created_at", { ascending: false })
      .limit(2),
    supabase
      .from("profiles")
      .select(
        "id, display_name, username, avatar_url, current_location, is_diaspora, profession"
      )
      .not("display_name", "is", null)
      .order("updated_at", { ascending: false })
      .limit(5),
  ]);

  const user = authRes.data.user;
  const upcomingMeetings =
    (upcomingMeetingsRes.data as unknown as Meeting[] | null) ?? [];
  const upcomingEvents =
    (upcomingEventsRes.data as unknown as CulturalEvent[] | null) ?? [];
  const recentStories = recentStoriesRes.data ?? [];
  const recentArtifacts = recentArtifactsRes.data ?? [];
  let recentPosts =
    (recentPostsRes.data as unknown as WallPost[] | null) ?? [];
  if (recentPostsRes.error) {
    const { data: fallbackPosts } = await supabase
      .from("posts")
      .select(
        "id, lineage_node_id, author_id, title, post_type, content, created_at, profiles(display_name, avatar_url, is_diaspora), lineage_nodes(name, slug)"
      )
      .order("created_at", { ascending: false })
      .limit(4);
    recentPosts = (fallbackPosts as unknown as WallPost[] | null) ?? [];
  }
  const featuredExhibition =
    ((featuredExhibitionRes.data as unknown as Exhibition[] | null) ?? [])[0] ??
    null;
  const recentMilestones =
    (timelineRes.data as unknown as TimelineEvent[] | null) ?? [];
  const languageEntries =
    (languageSpotlightRes.data as unknown as LanguageEntry[] | null) ?? [];
  const dayIndex = new Date().getDate();
  const spotlightWord =
    languageEntries.length > 0
      ? languageEntries[dayIndex % languageEntries.length]
      : null;
  const activeProjects =
    (activeProjectsRes.data as unknown as Project[] | null) ?? [];
  const recentProfiles = (recentProfilesRes.data as Profile[] | null) ?? [];

  return (
    <>
      {/* Welcome Gate / Hero Section */}
      <div className="bg-gray-900 text-white py-16 px-6 border-b-4 border-blue-600">
        <div className="max-w-6xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-gray-800/90 border border-gray-700 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400 mb-4">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            Iwhuruohna Digital Homeland
          </div>
          <h1 className="text-4xl md:text-6xl font-bold tracking-tight mb-4">
            Ogbaki-Ikwerre
          </h1>
          <p className="text-lg md:text-xl text-gray-300 max-w-2xl mx-auto">
            Know your roots, preserve our history, speak our tongue, and stay
            connected across the homeland and diaspora.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/explore"
              className="px-6 py-3 bg-blue-600 text-white font-bold rounded-full hover:bg-blue-700 transition-colors shadow-lg text-sm sm:text-base"
            >
              Explore Knowledge Map
            </Link>
            <Link
              href="/roots"
              className="px-6 py-3 bg-white text-gray-900 font-bold rounded-full hover:bg-gray-100 transition-colors shadow-lg text-sm sm:text-base"
            >
              Find My Roots
            </Link>
            <Link
              href="/feed"
              className="px-6 py-3 bg-gray-800 border border-gray-700 text-white font-semibold rounded-full hover:bg-gray-700 transition-colors text-sm sm:text-base"
            >
              Town Square Feed
            </Link>
            <Link
              href="/youth"
              className="px-6 py-3 bg-amber-400 text-gray-950 font-bold rounded-full hover:bg-amber-300 transition-colors shadow-lg text-sm sm:text-base"
            >
              Youth &amp; Creators Hub
            </Link>
            {!user ? (
              <Link
                href="/auth"
                className="px-6 py-3 border border-amber-400/60 text-amber-300 font-semibold rounded-full hover:bg-amber-400/10 transition-colors text-sm sm:text-base"
              >
                Join Ogbaki
              </Link>
            ) : (
              <Link
                href="/roots/my-lineage"
                className="px-6 py-3 border border-gray-600 text-gray-200 font-semibold rounded-full hover:bg-gray-800 transition-colors text-sm sm:text-base"
              >
                My Lineage Road
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-10 space-y-12">
        {/* Quick Contribute & Explore Districts */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-gray-900">
              Explore &amp; Participate
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <Link
                href="/feed"
                className="rounded-full bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 hover:bg-blue-100"
              >
                + Post Update
              </Link>
              <Link
                href="/museum/upload"
                className="rounded-full bg-orange-50 text-orange-700 border border-orange-200 px-3 py-1 hover:bg-orange-100"
              >
                + Upload Artifact
              </Link>
              <Link
                href="/stories"
                className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 hover:bg-emerald-100"
              >
                + Share Oral Story
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {QUICK_DISTRICTS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`p-4 bg-white border border-gray-200 rounded-xl shadow-sm hover:shadow-md ${item.borderHover} transition-all text-center group`}
              >
                <span className="block text-2xl mb-1.5">{item.icon}</span>
                <span
                  className={`block font-bold text-sm text-gray-900 ${item.textHover}`}
                >
                  {item.title}
                </span>
                <span className="block text-[11px] text-gray-500 mt-0.5">
                  {item.subtitle}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Cultural Spotlights: Virtual Exhibition + Word of the Day */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-gradient-to-br from-slate-900 via-gray-900 to-blue-950 text-white rounded-2xl p-6 sm:p-7 border border-gray-800 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
                  Featured Virtual Exhibition
                </span>
                {featuredExhibition?.era_span && (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/10 text-gray-200">
                    {featuredExhibition.era_span}
                  </span>
                )}
              </div>

              {featuredExhibition ? (
                <>
                  <h2 className="text-2xl font-extrabold leading-tight">
                    {featuredExhibition.title}
                  </h2>
                  {featuredExhibition.subtitle && (
                    <p className="text-sm font-medium text-blue-200 mt-1">
                      {featuredExhibition.subtitle}
                    </p>
                  )}
                  <p className="text-sm text-gray-300 mt-3 line-clamp-3 leading-relaxed">
                    {featuredExhibition.description}
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-2xl font-extrabold leading-tight">
                    Curate Iwhuruohna Heritage Exhibitions
                  </h2>
                  <p className="text-sm text-gray-300 mt-2 leading-relaxed">
                    Bring photographs, elders&apos; recordings, and lineage
                    milestones together into guided digital exhibitions.
                  </p>
                </>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href={
                  featuredExhibition
                    ? `/exhibitions/${featuredExhibition.id}`
                    : "/exhibitions"
                }
                className="rounded-xl bg-amber-400 text-gray-950 px-4 py-2 text-xs font-bold hover:bg-amber-300 transition-colors"
              >
                {featuredExhibition
                  ? "Enter Exhibition →"
                  : "Browse Exhibitions →"}
              </Link>
              <Link
                href="/timeline"
                className="rounded-xl border border-white/20 px-4 py-2 text-xs font-semibold text-gray-200 hover:bg-white/10 transition-colors"
              >
                Historical Timeline →
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-amber-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[11px] font-bold uppercase tracking-widest text-amber-700">
                  Ikwerre Language Spotlight
                </span>
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <Link
                    href="/language/learn"
                    className="text-green-700 hover:underline"
                  >
                    Learning Academy &rarr;
                  </Link>
                  <Link
                    href="/language"
                    className="text-blue-700 hover:underline"
                  >
                    Phrasebook &rarr;
                  </Link>
                </div>
              </div>

              {spotlightWord ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h3 className="text-2xl font-extrabold text-gray-900">
                      {spotlightWord.word}
                    </h3>
                    {spotlightWord.pronunciation && (
                      <span className="text-xs font-mono text-gray-500">
                        /{spotlightWord.pronunciation}/
                      </span>
                    )}
                    {spotlightWord.dialect && (
                      <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        {spotlightWord.dialect}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-gray-800">
                    &ldquo;{spotlightWord.meaning}&rdquo;
                  </p>
                  {spotlightWord.example_sentence && (
                    <p className="text-xs text-gray-600 bg-amber-50/60 border border-amber-100 rounded-lg px-3 py-2">
                      <span className="font-semibold text-gray-800">
                        {spotlightWord.example_sentence}
                      </span>
                      {spotlightWord.example_translation && (
                        <span className="block text-gray-500 mt-0.5">
                          {spotlightWord.example_translation}
                        </span>
                      )}
                    </p>
                  )}
                  {spotlightWord.audio_url && (
                    <div className="pt-1">
                      <LanguageAudioPlayer src={spotlightWord.audio_url} />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 py-2">
                  <h3 className="text-lg font-bold text-gray-900">
                    Speak &amp; Preserve Ikwerre
                  </h3>
                  <p className="text-sm text-gray-600">
                    Record pronunciations, everyday greetings, and elders&apos;
                    proverbs so younger generations at home and abroad can
                    listen and learn.
                  </p>
                  <Link
                    href="/language"
                    className="inline-block rounded-xl bg-amber-600 text-white px-4 py-2 text-xs font-bold hover:bg-amber-700"
                  >
                    Record First Word &rarr;
                  </Link>
                </div>
              )}
            </div>

            {spotlightWord && (
              <p className="text-[11px] text-gray-500 mt-4 pt-3 border-t border-gray-100">
                Category:{" "}
                <span className="font-semibold text-gray-700 capitalize">
                  {spotlightWord.category.replace(/_/g, " ")}
                </span>{" "}
                &bull; Rotates daily from community entries
              </p>
            )}
          </div>
        </section>

        {/* Main Two-Column Activity Area */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          {/* Left 2 Columns: Live Town Square + Archive + Stories + Timeline */}
          <div className="md:col-span-2 space-y-12">
            {/* Live Town Square Feed Preview */}
            <section>
              <div className="flex justify-between items-center mb-5 border-b border-gray-200 pb-2">
                <div>
                  <h2 className="text-2xl font-bold text-gray-900">
                    Live in the Town Square
                  </h2>
                  <p className="text-xs text-gray-500">
                    Latest greetings, questions, and updates from members
                  </p>
                </div>
                <Link
                  href="/feed"
                  className="text-sm font-semibold text-blue-600 hover:underline shrink-0"
                >
                  Open Town Square &rarr;
                </Link>
              </div>

              {recentPosts.length === 0 ? (
                <div className="p-6 bg-white border border-dashed border-gray-300 rounded-xl text-sm text-gray-600 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <span>
                    The Town Square is ready for greetings from home and the
                    diaspora.
                  </span>
                  <Link
                    href="/feed"
                    className="shrink-0 rounded-lg bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-700"
                  >
                    Say Hello in Town Square &rarr;
                  </Link>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {recentPosts.map((post) => {
                    const author = unwrapRelation(post.profiles);
                    const node = unwrapRelation(post.lineage_nodes);
                    const typeLabel =
                      POST_TYPE_LABELS[post.post_type || "discussion"] ||
                      "Discussion";
                    return (
                      <Link
                        key={post.id}
                        href="/feed"
                        className="block p-4 sm:p-5 bg-white border border-gray-200 rounded-xl shadow-sm hover:border-blue-300 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <MemberAvatar
                              src={author?.avatar_url}
                              name={author?.display_name || "Member"}
                              sizeClass="w-9 h-9 text-xs"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-gray-900 truncate">
                                {author?.display_name || "Community Member"}
                              </p>
                              <p className="text-[11px] text-gray-500">
                                {author?.is_diaspora ? "Diaspora" : "Homeland"}
                                {node?.name ? ` • ${node.name}` : ""}
                                {" • "}
                                {formatShortDate(post.created_at)}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {post.skill_tag && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                {post.skill_tag}
                              </span>
                            )}
                            <span className="text-[10px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                              {typeLabel}
                            </span>
                          </div>
                        </div>
                        {post.title && (
                          <h3 className="text-base font-bold text-gray-900 mt-3">
                            {post.title}
                          </h3>
                        )}
                        <p className="text-sm text-gray-700 mt-1.5 line-clamp-2">
                          {post.content}
                        </p>
                        {post.media_url && post.media_type === "image" && (
                          <div className="mt-3 overflow-hidden rounded-lg border border-gray-200 bg-gray-100 max-h-44">
                            <img
                              src={post.media_url}
                              alt={post.media_name || post.title || "Post media"}
                              className="w-full h-44 object-cover"
                            />
                          </div>
                        )}
                        {(post.media_url && post.media_type !== "image") ||
                        post.promo_url ? (
                          <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] font-semibold text-blue-700">
                            {post.media_url && post.media_type === "audio" && (
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200">
                                🎵 Audio / Track Attached
                              </span>
                            )}
                            {post.media_url && post.media_type === "video" && (
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200">
                                🎥 Video Attached
                              </span>
                            )}
                            {post.promo_url && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                🔗 Featured Link Included
                              </span>
                            )}
                          </div>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Latest Artifacts Gallery */}
            <section>
              <div className="flex justify-between items-center mb-5 border-b border-gray-200 pb-2">
                <h2 className="text-2xl font-bold text-gray-900">
                  New to the Living Museum
                </h2>
                <Link
                  href="/museum"
                  className="text-sm font-medium text-blue-600 hover:underline"
                >
                  Browse Archive &rarr;
                </Link>
              </div>
              {recentArtifacts.length === 0 ? (
                <div className="p-6 bg-white border border-gray-200 rounded-xl text-sm text-gray-500">
                  No photographs, videos, or artifacts archived yet.{" "}
                  <Link
                    href="/museum/upload"
                    className="text-blue-600 hover:underline font-medium"
                  >
                    Contribute to the archive &rarr;
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {recentArtifacts.map((artifact) => (
                    <Link
                      href={`/museum/${artifact.id}`}
                      key={artifact.id}
                      className="relative h-48 rounded-xl overflow-hidden group shadow-sm border border-gray-200"
                    >
                      <ArtifactThumbnail
                        artifact={artifact}
                        className="w-full h-full"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-gray-900 via-transparent to-transparent opacity-80" />
                      <div className="pointer-events-none absolute bottom-0 left-0 right-0 p-4">
                        <p className="text-white font-bold text-sm line-clamp-2">
                          {artifact.title}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Stories + Timeline Milestones */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <section>
                <div className="flex justify-between items-center mb-4 border-b border-gray-200 pb-2">
                  <h2 className="text-xl font-bold text-gray-900">
                    Recent Oral Histories
                  </h2>
                  <Link
                    href="/stories"
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    View All &rarr;
                  </Link>
                </div>
                {recentStories.length === 0 ? (
                  <div className="p-5 bg-white border border-gray-200 rounded-xl text-sm text-gray-500">
                    No oral histories archived yet.{" "}
                    <Link
                      href="/stories"
                      className="text-blue-600 hover:underline font-medium"
                    >
                      Preserve the first story &rarr;
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {recentStories.map((story) => {
                      const author = unwrapRelation(story.profiles);
                      return (
                        <Link
                          href={`/stories/${story.id}`}
                          key={story.id}
                          className="p-4 bg-white border border-gray-200 rounded-xl shadow-sm hover:border-blue-300 transition-colors flex flex-col"
                        >
                          <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wide mb-1">
                            {story.story_type.replace(/_/g, " ")}
                          </span>
                          <h3 className="text-base font-bold text-gray-900 line-clamp-1">
                            {story.title}
                          </h3>
                          <span className="text-xs text-gray-500 mt-1">
                            Preserved by{" "}
                            {author?.display_name || "Community Member"}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>

              <section>
                <div className="flex justify-between items-center mb-4 border-b border-gray-200 pb-2">
                  <h2 className="text-xl font-bold text-gray-900">
                    Historical Milestones
                  </h2>
                  <Link
                    href="/timeline"
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Full Timeline &rarr;
                  </Link>
                </div>
                {recentMilestones.length === 0 ? (
                  <div className="p-5 bg-white border border-gray-200 rounded-xl text-sm text-gray-500">
                    Explore key chapters of Iwhuruohna history.{" "}
                    <Link
                      href="/timeline"
                      className="text-blue-600 hover:underline font-medium"
                    >
                      Open Timeline &rarr;
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {recentMilestones.map((item) => {
                      const node = unwrapRelation(item.lineage_nodes);
                      return (
                        <Link
                          key={item.id}
                          href="/timeline"
                          className="p-4 bg-white border border-gray-200 rounded-xl shadow-sm hover:border-amber-300 transition-colors block"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
                              {item.year_label}
                            </span>
                            {node?.name && (
                              <span className="text-[11px] text-gray-500 truncate">
                                {node.name}
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-gray-900 line-clamp-1">
                            {item.title}
                          </h3>
                          <p className="text-xs text-gray-600 mt-1 line-clamp-2">
                            {item.summary}
                          </p>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Lineage Road Strip */}
            <section className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">
                    The Iwhuruohna Lineage Road
                  </h2>
                  <p className="text-xs text-gray-600">
                    Trace belonging from shared origins down to clans,
                    communities, families, and kitchens.
                  </p>
                </div>
                <Link
                  href="/explore"
                  className="text-xs font-semibold text-blue-600 hover:underline shrink-0"
                >
                  Open Full Map &rarr;
                </Link>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
                {[
                  "Iwhuruohna",
                  "Clans",
                  "Clusters",
                  "Communities",
                  "Lineage Branches",
                  "Families & Kitchens",
                ].map((step, index, arr) => (
                  <div key={step} className="flex items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-800 border border-gray-200">
                      {step}
                    </span>
                    {index < arr.length - 1 && (
                      <span className="text-gray-400">&rarr;</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right Column: Gatherings, Projects & Welcoming Kinsfolk */}
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-6">
              {/* Upcoming Meetings & Cultural Events */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-4 border-b pb-2">
                  <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 bg-green-500 rounded-full animate-pulse" />
                    Gatherings &amp; Events
                  </h2>
                  <Link
                    href="/events"
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Calendar &rarr;
                  </Link>
                </div>

                {upcomingMeetings.length === 0 &&
                upcomingEvents.length === 0 ? (
                  <div className="space-y-2 text-xs text-gray-500">
                    <p className="italic">
                      No upcoming meetings or cultural events scheduled yet.
                    </p>
                    <div className="flex gap-3 pt-1 font-semibold">
                      <Link
                        href="/meetings"
                        className="text-blue-600 hover:underline"
                      >
                        Meetings Hall &rarr;
                      </Link>
                      <Link
                        href="/events"
                        className="text-green-700 hover:underline"
                      >
                        Post Event &rarr;
                      </Link>
                    </div>
                  </div>
                ) : (
                  <ul className="space-y-4">
                    {upcomingMeetings.map((meet) => {
                      const org = unwrapRelation(meet.organizations);
                      return (
                        <li
                          key={`m-${meet.id}`}
                          className="relative pl-4 border-l-2 border-blue-200"
                        >
                          <span className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-blue-500" />
                          <span className="block text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                            {org?.name || "Community Meeting"}
                          </span>
                          <Link
                            href={`/meetings/${meet.id}`}
                            className="font-bold text-gray-900 text-sm hover:text-blue-700 leading-snug block"
                          >
                            {meet.title}
                          </Link>
                          <span className="text-xs text-gray-600 block mt-0.5">
                            {formatShortDate(meet.meeting_date)}
                            {meet.location ? ` • 📍 ${meet.location}` : ""}
                          </span>
                        </li>
                      );
                    })}
                    {upcomingEvents.map((ev) => {
                      const node = unwrapRelation(ev.lineage_nodes);
                      return (
                        <li
                          key={`e-${ev.id}`}
                          className="relative pl-4 border-l-2 border-amber-200"
                        >
                          <span className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-amber-500" />
                          <span className="block text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                            {ev.event_type.replace(/_/g, " ")}
                            {node?.name ? ` • ${node.name}` : ""}
                          </span>
                          <Link
                            href="/events"
                            className="font-bold text-gray-900 text-sm hover:text-amber-700 leading-snug block"
                          >
                            {ev.title}
                          </Link>
                          <span className="text-xs text-gray-600 block mt-0.5">
                            {formatShortDate(ev.event_date)} • 📍 {ev.location}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Active Community Projects */}
              <div className="pt-5 border-t border-gray-100">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-gray-900">
                    Community Projects
                  </h3>
                  <Link
                    href="/projects"
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    View All &rarr;
                  </Link>
                </div>

                {activeProjects.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    No active development projects yet.{" "}
                    <Link
                      href="/projects"
                      className="text-blue-600 hover:underline font-semibold"
                    >
                      Start a project &rarr;
                    </Link>
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeProjects.map((proj) => {
                      const org = unwrapRelation(proj.organizations);
                      const target = proj.target_amount ?? 0;
                      const collected = proj.collected_amount ?? 0;
                      const pct =
                        target > 0
                          ? Math.min(100, Math.round((collected / target) * 100))
                          : 0;
                      return (
                        <Link
                          key={proj.id}
                          href={`/projects/${proj.id}`}
                          className="block rounded-xl border border-gray-200 p-3 hover:border-green-300 transition-colors"
                        >
                          {org?.name && (
                            <p className="text-[10px] font-semibold uppercase text-gray-500">
                              {org.name}
                            </p>
                          )}
                          <p className="text-sm font-bold text-gray-900 line-clamp-1">
                            {proj.title}
                          </p>
                          {target > 0 && (
                            <div className="mt-2">
                              <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
                                <div
                                  className="h-full bg-green-600 rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <p className="text-[11px] text-gray-500 mt-1">
                                ₦{collected.toLocaleString()} / ₦
                                {target.toLocaleString()} ({pct}%)
                              </p>
                            </div>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Kinsfolk Across Homeland & Diaspora */}
              {recentProfiles.length > 0 && (
                <div className="pt-5 border-t border-gray-100">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-bold text-gray-900">
                      Kinsfolk in Ogbaki
                    </h3>
                    <Link
                      href={user ? "/connect" : "/auth"}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      {user ? "Connect →" : "Join →"}
                    </Link>
                  </div>
                  <ul className="space-y-2.5">
                    {recentProfiles.map((member) => (
                      <li
                        key={member.id}
                        className="flex items-center gap-2.5 text-xs"
                      >
                        <MemberAvatar
                          src={member.avatar_url}
                          name={member.display_name || member.username || "M"}
                          sizeClass="w-8 h-8 text-[11px]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-gray-900 truncate">
                            {member.display_name || member.username}
                          </p>
                          <p className="text-[11px] text-gray-500 truncate">
                            {member.is_diaspora ? "Diaspora" : "Homeland"}
                            {member.current_location
                              ? ` • ${member.current_location}`
                              : member.profession
                                ? ` • ${member.profession}`
                                : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!user && (
                <div className="pt-4 border-t border-gray-100">
                  <h3 className="font-bold text-gray-900 text-sm mb-1">
                    Claim Your Roots
                  </h3>
                  <p className="text-xs text-gray-600 mb-3">
                    Create your Ogbaki identity, connect with family, and join
                    community rooms.
                  </p>
                  <Link
                    href="/auth"
                    className="block w-full text-center py-2.5 bg-gray-900 text-white text-sm font-semibold rounded-xl hover:bg-gray-800 transition-colors"
                  >
                    Create Account / Log In
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export default function Home() {
  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <Suspense
        fallback={
          <div className="bg-gray-900 text-white py-20 px-6 text-center border-b-4 border-blue-600">
            <h1 className="text-4xl md:text-6xl font-bold tracking-tight mb-4">
              Ogbaki-Ikwerre
            </h1>
            <p className="text-lg md:text-xl text-gray-300 max-w-2xl mx-auto">
              Loading your cultural homeland...
            </p>
          </div>
        }
      >
        <HomeContent />
      </Suspense>
    </div>
  );
}
