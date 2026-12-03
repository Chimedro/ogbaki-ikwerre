import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MemberAvatar from "@/components/ui/MemberAvatar";
import GrowthBadgesCard from "@/components/profile/GrowthBadgesCard";
import {
  unwrapRelation,
  type LineageNode,
  type Profile,
  type Story,
  type WallPost,
  type YouthSpotlight,
} from "@/types/database";

async function MemberProfileContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();

  const [authRes, profRes, personRes] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("people")
      .select(
        "id, full_name, biography, person_lineage_memberships(status, lineage_nodes(name, slug))"
      )
      .eq("profile_id", id)
      .maybeSingle(),
  ]);

  if (profRes.error || !profRes.data) {
    notFound();
  }

  const viewer = authRes.data.user;
  const member = profRes.data as Profile;
  const isMe = viewer?.id === member.id;

  let isConnected = false;
  if (viewer && !isMe) {
    const { data: conn } = await supabase
      .from("member_connections")
      .select("id")
      .eq("status", "accepted")
      .or(
        `and(requester_id.eq.${viewer.id},recipient_id.eq.${member.id}),and(requester_id.eq.${member.id},recipient_id.eq.${viewer.id})`
      )
      .limit(1);
    isConnected = Boolean(conn && conn.length > 0);
  }

  const [
    storiesRes,
    artifactsCountRes,
    postsRes,
    spotlightsRes,
    langContribRes,
    langMasteredRes,
    reactionsRes,
    cheersRes,
    connectionsCountRes,
    oppCountRes,
  ] = await Promise.all([
    supabase
      .from("stories")
      .select("id, title, story_type, created_at")
      .eq("contributor_id", member.id)
      .order("created_at", { ascending: false })
      .limit(4),
    supabase
      .from("artifacts")
      .select("id", { count: "exact", head: true })
      .eq("submitted_by", member.id)
      .eq("status", "published"),
    supabase
      .from("posts")
      .select("id, title, post_type, content, created_at")
      .eq("author_id", member.id)
      .order("created_at", { ascending: false })
      .limit(4),
    supabase
      .from("youth_spotlights")
      .select("id, creator_name, headline, skill_guild, spotlight_type")
      .or(`submitted_by.eq.${member.id},profile_id.eq.${member.id}`)
      .limit(4),
    supabase
      .from("language_entries")
      .select("id", { count: "exact", head: true })
      .eq("contributor_id", member.id),
    supabase
      .from("language_progress")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", member.id)
      .gte("mastery_level", 2),
    supabase
      .from("post_reactions")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", member.id),
    supabase
      .from("youth_cheers")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", member.id),
    supabase
      .from("member_connections")
      .select("id", { count: "exact", head: true })
      .eq("status", "accepted")
      .or(`requester_id.eq.${member.id},recipient_id.eq.${member.id}`),
    supabase
      .from("opportunities")
      .select("id", { count: "exact", head: true })
      .eq("provider_id", member.id)
      .in("opp_type", ["mentorship", "can_help"]),
  ]);

  const stories = (storiesRes.data as Story[] | null) ?? [];
  const posts = (postsRes.data as WallPost[] | null) ?? [];
  const spotlights = (spotlightsRes.data as YouthSpotlight[] | null) ?? [];

  const linkedPerson = personRes.data as
    | {
        id: string;
        full_name: string;
        biography: string | null;
        person_lineage_memberships?: {
          status: string;
          lineage_nodes?:
            | Pick<LineageNode, "name" | "slug">
            | Pick<LineageNode, "name" | "slug">[]
            | null;
        }[];
      }
    | null;

  const verifiedBranches = (linkedPerson?.person_lineage_memberships ?? [])
    .filter((m) => m.status === "verified" || m.status === "approved")
    .map((m) => unwrapRelation(m.lineage_nodes))
    .filter((n): n is Pick<LineageNode, "name" | "slug"> => Boolean(n));

  const badgeActivity = {
    isMentor: Boolean(member.is_mentor),
    mentorshipsCount: oppCountRes.count ?? 0,
    spotlightsCount: spotlights.length,
    postsCount: posts.length,
    languageContribCount: langContribRes.count ?? 0,
    languageMasteredCount: langMasteredRes.count ?? 0,
    storiesCount: stories.length,
    artifactsCount: artifactsCountRes.count ?? 0,
    cheersAndReactionsCount:
      (reactionsRes.count ?? 0) + (cheersRes.count ?? 0),
    connectionsCount: connectionsCountRes.count ?? 0,
  };

  return (
    <div className="min-h-screen bg-[#fcfaf5] pb-20">
      <div className="bg-gray-900 text-white py-12 px-6 border-b-4 border-blue-600">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
            <MemberAvatar
              src={member.avatar_url}
              name={member.display_name || member.username || "Member"}
              sizeClass="w-24 h-24 text-3xl ring-4 ring-gray-700"
            />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span
                  className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                    member.is_diaspora
                      ? "bg-indigo-500/20 text-indigo-200 border border-indigo-400/40"
                      : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                  }`}
                >
                  {member.is_diaspora ? "Diaspora" : "Homeland"}
                </span>
                {member.is_mentor && (
                  <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/40">
                    🧭 Mentor
                  </span>
                )}
              </div>
              <h1 className="text-3xl font-extrabold">
                {member.display_name || "Ogbaki Member"}
              </h1>
              <p className="text-sm text-gray-300">
                {member.username ? `@${member.username}` : ""}
                {member.username && member.profession ? " • " : ""}
                {member.profession || ""}
                {member.current_location
                  ? ` • 📍 ${member.current_location}`
                  : ""}
              </p>
              {member.bio && (
                <p className="text-sm text-gray-300 max-w-xl pt-1">
                  {member.bio}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-center sm:justify-end gap-2.5 shrink-0">
            {isMe ? (
              <Link
                href="/profile"
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
              >
                Edit My Profile
              </Link>
            ) : isConnected ? (
              <Link
                href={`/messages?with=${member.id}`}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
              >
                💬 Message
              </Link>
            ) : (
              <Link
                href="/connect"
                className="rounded-xl bg-white text-gray-900 px-5 py-2.5 text-sm font-bold hover:bg-gray-100"
              >
                🤝 Connect in Network
              </Link>
            )}
            <Link
              href="/messages"
              className="rounded-xl border border-gray-600 px-4 py-2.5 text-sm font-semibold text-gray-200 hover:bg-gray-800"
            >
              &larr; Messages
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">
        {/* Lineage & Mentor Info */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-3">
            <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
              Roots &amp; Lineage Record
            </h2>
            {verifiedBranches.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {verifiedBranches.map((b) => (
                  <Link
                    key={b.slug}
                    href={`/explore/${b.slug}`}
                    className="rounded-full bg-green-50 border border-green-200 px-3 py-1 text-xs font-semibold text-green-800 hover:bg-green-100"
                  >
                    🌱 {b.name}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                No verified lineage branches displayed yet.
              </p>
            )}
            {linkedPerson && (
              <Link
                href={`/people/${linkedPerson.id}`}
                className="inline-block text-xs font-bold text-blue-700 hover:underline pt-1"
              >
                Open Cultural Lineage Bio ({linkedPerson.full_name}) &rarr;
              </Link>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-3">
            <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
              Skills, Mentorship &amp; Support
            </h2>
            {member.is_mentor ? (
              <div className="space-y-2 text-sm text-gray-700">
                {member.mentor_topics && (
                  <p>
                    <span className="font-bold text-gray-900">
                      Mentors on:{" "}
                    </span>
                    {member.mentor_topics}
                  </p>
                )}
                {member.open_to_help && (
                  <p>
                    <span className="font-bold text-gray-900">
                      Can help with:{" "}
                    </span>
                    {member.open_to_help}
                  </p>
                )}
                <Link
                  href="/opportunities"
                  className="inline-block text-xs font-bold text-purple-700 hover:underline pt-1"
                >
                  Request Mentorship on Board &rarr;
                </Link>
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                {member.profession
                  ? `Field: ${member.profession}`
                  : "Active member of the Ogbaki-Ikwerre community."}
              </p>
            )}
          </div>
        </div>

        <GrowthBadgesCard activity={badgeActivity} />

        {/* Spotlights & Town Square Highlights */}
        {(spotlights.length > 0 || posts.length > 0 || stories.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {posts.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-3">
                <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
                  Recent Town Square Posts
                </h2>
                <ul className="space-y-3">
                  {posts.map((p) => (
                    <li
                      key={p.id}
                      className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-xs space-y-1"
                    >
                      {p.title && (
                        <p className="font-bold text-gray-900 text-sm">
                          {p.title}
                        </p>
                      )}
                      <p className="text-gray-700 line-clamp-2">{p.content}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(spotlights.length > 0 || stories.length > 0) && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-3">
                <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
                  Creative Spotlights &amp; Oral Histories
                </h2>
                <ul className="space-y-3">
                  {spotlights.map((s) => (
                    <li
                      key={s.id}
                      className="rounded-xl border border-amber-100 bg-amber-50/50 p-3 text-xs"
                    >
                      <p className="font-bold text-gray-900 text-sm">
                        {s.headline}
                      </p>
                      <p className="text-amber-800 font-semibold mt-0.5">
                        {s.skill_guild}
                      </p>
                    </li>
                  ))}
                  {stories.map((st) => (
                    <li key={st.id}>
                      <Link
                        href={`/stories/${st.id}`}
                        className="block rounded-xl border border-gray-100 bg-gray-50 p-3 hover:border-blue-200"
                      >
                        <p className="font-bold text-gray-900 text-sm">
                          {st.title}
                        </p>
                        <p className="text-xs text-blue-700 mt-0.5 capitalize">
                          {st.story_type.replace(/_/g, " ")} &rarr;
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function MemberProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#fcfaf5] flex items-center justify-center text-gray-500">
          Loading member profile...
        </div>
      }
    >
      <MemberProfileContent params={params} />
    </Suspense>
  );
}
