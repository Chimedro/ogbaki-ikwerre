import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import ProfileEditor from "@/components/profile/ProfileEditor";
import GrowthBadgesCard from "@/components/profile/GrowthBadgesCard";
import ArtifactThumbnail from "@/components/museum/ArtifactThumbnail";
import { unwrapRelation, type Profile } from "@/types/database";

async function ProfileContent() {
  await connection();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/auth");
  }

  // Fetch Profile, Linked Person, Claims, Stories, Artifacts, and Growth Badge Counts
  const [
    { data: profile },
    { data: linkedPerson },
    { data: claims },
    { data: stories },
    { data: artifacts },
    oppCountRes,
    spotlightCountRes,
    postsCountRes,
    langContribRes,
    langMasteredRes,
    reactionsRes,
    cheersRes,
    connectionsRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("people")
      .select("id, full_name")
      .eq("profile_id", user.id)
      .maybeSingle(),
    supabase
      .from("lineage_claims")
      .select("id, status, lineage_nodes(name), people(full_name)")
      .eq("submitted_by", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("stories")
      .select("id, title, story_type, created_at")
      .eq("contributor_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("artifacts")
      .select("id, title, artifact_type, file_url, external_media_url, status, visibility, created_at")
      .eq("submitted_by", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("opportunities")
      .select("id", { count: "exact", head: true })
      .eq("provider_id", user.id)
      .in("opp_type", ["mentorship", "can_help"]),
    supabase
      .from("youth_spotlights")
      .select("id", { count: "exact", head: true })
      .or(`submitted_by.eq.${user.id},profile_id.eq.${user.id}`),
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("author_id", user.id),
    supabase
      .from("language_entries")
      .select("id", { count: "exact", head: true })
      .eq("contributor_id", user.id),
    supabase
      .from("language_progress")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", user.id)
      .gte("mastery_level", 2),
    supabase
      .from("post_reactions")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", user.id),
    supabase
      .from("youth_cheers")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", user.id),
    supabase
      .from("member_connections")
      .select("id", { count: "exact", head: true })
      .eq("status", "accepted")
      .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`),
  ]);

  const typedProfile = (profile as Profile | null) ?? null;
  const badgeActivity = {
    isMentor: Boolean(typedProfile?.is_mentor),
    mentorshipsCount: oppCountRes.count ?? 0,
    spotlightsCount: spotlightCountRes.count ?? 0,
    postsCount: postsCountRes.count ?? 0,
    languageContribCount: langContribRes.count ?? 0,
    languageMasteredCount: langMasteredRes.count ?? 0,
    storiesCount: stories?.length ?? 0,
    artifactsCount: artifacts?.length ?? 0,
    cheersAndReactionsCount:
      (reactionsRes.count ?? 0) + (cheersRes.count ?? 0),
    connectionsCount: connectionsRes.count ?? 0,
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Profile Header */}
      <div className="bg-gray-900 text-white py-16 px-6">
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-center gap-8">
          <div className="w-32 h-32 rounded-full bg-blue-800 border-4 border-gray-700 flex items-center justify-center text-5xl font-bold flex-shrink-0 overflow-hidden">
            {typedProfile?.avatar_url ? (
              <img
                src={typedProfile.avatar_url}
                alt={typedProfile.display_name || "Profile avatar"}
                className="w-full h-full object-cover"
              />
            ) : (
              typedProfile?.display_name?.charAt(0) ||
              user.email?.charAt(0).toUpperCase() ||
              "U"
            )}
          </div>
          <div className="text-center md:text-left">
            <h1 className="text-4xl font-bold mb-2">
              {typedProfile?.display_name || "Community Member"}
            </h1>
            <p className="text-gray-400 text-lg">
              @{typedProfile?.username || "member"}
            </p>
            {typedProfile?.bio && (
              <p className="mt-4 text-gray-300 max-w-xl">{typedProfile.bio}</p>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-12">
        {/* Left Column: Account Identity & Claims */}
        <div className="md:col-span-1 space-y-8">
          <ProfileEditor
            userId={user.id}
            userEmail={user.email || ""}
            initialProfile={typedProfile}
            linkedPerson={linkedPerson ?? null}
          />

          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h2 className="text-xl font-bold text-gray-900">
                My Lineage Claims
              </h2>
              <Link
                href="/roots"
                className="text-xs text-blue-600 font-medium hover:underline"
              >
                New Claim +
              </Link>
            </div>
            {!claims || claims.length === 0 ? (
              <div className="text-sm text-gray-500">
                <p className="mb-3">You haven&apos;t claimed your roots yet.</p>
                <Link
                  href="/roots"
                  className="text-blue-600 font-medium hover:underline"
                >
                  Submit a lineage claim &rarr;
                </Link>
              </div>
            ) : (
              <ul className="space-y-4">
                {claims.map((claim) => {
                  const person = unwrapRelation(claim.people);
                  const node = unwrapRelation(claim.lineage_nodes);
                  const isApproved =
                    claim.status === "verified" || claim.status === "approved";

                  return (
                    <li
                      key={claim.id}
                      className="p-3 bg-gray-50 rounded-lg border border-gray-100"
                    >
                      <div className="flex justify-between items-start mb-1">
                        <span className="font-semibold text-gray-900 text-sm">
                          {person?.full_name}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-1 rounded uppercase font-bold tracking-wider ${
                            isApproved
                              ? "bg-green-100 text-green-800"
                              : claim.status === "rejected"
                                ? "bg-red-100 text-red-800"
                                : claim.status === "needs_more_information"
                                  ? "bg-orange-100 text-orange-800"
                                  : "bg-yellow-100 text-yellow-800"
                          }`}
                        >
                          {claim.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500">
                        Connection to {node?.name}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-4 pt-3 border-t border-gray-100">
              <Link
                href="/roots/my-lineage"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                View My Lineage Road &rarr;
              </Link>
            </div>
          </section>
        </div>

        {/* Right Column: Growth Badges & Contributions */}
        <div className="md:col-span-2 space-y-8">
          <GrowthBadgesCard activity={badgeActivity} />

          {/* Stories Contributed */}
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h2 className="text-xl font-bold text-gray-900">
                My Preserved Stories
              </h2>
              <Link
                href="/stories"
                className="text-sm text-blue-600 font-medium hover:underline"
              >
                Add Story +
              </Link>
            </div>
            {!stories || stories.length === 0 ? (
              <p className="text-sm text-gray-500 italic">
                You haven&apos;t preserved any stories or oral histories yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {stories.map((story) => (
                  <li key={story.id}>
                    <Link
                      href={`/stories/${story.id}`}
                      className="flex justify-between items-center p-3 hover:bg-gray-50 rounded-lg transition-colors"
                    >
                      <div>
                        <p className="font-bold text-gray-900 text-sm">
                          {story.title}
                        </p>
                        <p className="text-xs text-gray-500 capitalize">
                          {story.story_type.replace(/_/g, " ")}
                        </p>
                      </div>
                      <span className="text-xs text-gray-400">
                        {new Date(story.created_at).toLocaleDateString()}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Artifacts Contributed */}
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h2 className="text-xl font-bold text-gray-900">
                My Museum Contributions
              </h2>
              <Link
                href="/museum/upload"
                className="text-sm text-blue-600 font-medium hover:underline"
              >
                Add Artifact +
              </Link>
            </div>
            {!artifacts || artifacts.length === 0 ? (
              <p className="text-sm text-gray-500 italic">
                You haven&apos;t added any photographs or artifacts to the Living
                Museum.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {artifacts.map((artifact) => (
                  <Link
                    href={`/museum/${artifact.id}`}
                    key={artifact.id}
                    className="relative aspect-square rounded-lg overflow-hidden border border-gray-200 group"
                  >
                    <ArtifactThumbnail
                      artifact={artifact}
                      className="w-full h-full"
                    />
                    {artifact.status && artifact.status !== "published" && (
                      <span
                        className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          artifact.status === "rejected"
                            ? "bg-red-600 text-white"
                            : "bg-amber-400 text-gray-950"
                        }`}
                      >
                        {artifact.status}
                      </span>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/60 p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <p className="text-white text-xs font-medium line-clamp-1">
                        {artifact.title}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default function MyOgbakiPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading profile...
        </div>
      }
    >
      <ProfileContent />
    </Suspense>
  );
}
