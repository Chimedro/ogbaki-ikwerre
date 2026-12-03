import { Suspense } from "react";
import { connection } from "next/server";
import CommunityWall from "@/components/community/CommunityWall";
import ArtifactThumbnail from "@/components/museum/ArtifactThumbnail";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  unwrapRelation,
  type LineageNode,
  type Meeting,
  type Position,
  type Project,
  type Story,
} from "@/types/database";

async function CommunityHubContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const supabase = await createClient();

  // 1. Fetch the specific community/node based on the URL slug
  const { data: node, error: nodeError } = await supabase
    .from("lineage_nodes")
    .select("*")
    .eq("slug", slug)
    .single();

  if (nodeError || !node) {
    notFound();
  }

  // 2. Fetch all nodes to build upward ancestral position breadcrumb, plus direct children, members, stories, artifacts, and orgs
  const [
    { data: allNodes },
    { data: children },
    { data: members },
    { data: artifacts },
    { data: stories },
    { data: orgs },
  ] = await Promise.all([
    supabase
      .from("lineage_nodes")
      .select("id, parent_id, name, slug, node_type"),
    supabase
      .from("lineage_nodes")
      .select("name, slug, node_type")
      .eq("parent_id", node.id)
      .order("name", { ascending: true }),
    supabase
      .from("person_lineage_memberships")
      .select(`membership_type, people ( id, full_name )`)
      .eq("lineage_node_id", node.id)
      .eq("status", "verified"),
    supabase
      .from("artifacts")
      .select("id, title, artifact_type, file_url, external_media_url, created_at")
      .eq("lineage_node_id", node.id)
      .eq("status", "published")
      .order("created_at", { ascending: false }),
    supabase
      .from("stories")
      .select("id, title, story_type, created_at, profiles(display_name)")
      .eq("lineage_node_id", node.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("organizations")
      .select("id, name, org_type")
      .eq("lineage_node_id", node.id),
  ]);

  // Build upward ancestral breadcrumb trail
  const nodeMap = new Map(
    ((allNodes || []) as LineageNode[]).map((n) => [n.id, n]),
  );
  const ancestralPath: LineageNode[] = [];
  const visited = new Set<string>();
  let cursor: LineageNode | undefined = node as LineageNode;
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    ancestralPath.unshift(cursor);
    cursor = cursor.parent_id ? nodeMap.get(cursor.parent_id) : undefined;
  }

  const orgIds = orgs?.map((o) => o.id) || [];

  let positions: Position[] = [];
  let meetings: Meeting[] = [];
  let projects: Project[] = [];

  if (orgIds.length > 0) {
    const [{ data: posData }, { data: meetData }, { data: projData }] =
      await Promise.all([
        supabase
          .from("positions")
          .select(`id, title, position_type, people(id, full_name)`)
          .in("organization_id", orgIds)
          .eq("is_active", true),
        supabase
          .from("meetings")
          .select("*")
          .in("organization_id", orgIds)
          .order("meeting_date", { ascending: true }),
        supabase
          .from("projects")
          .select("*")
          .in("organization_id", orgIds)
          .order("created_at", { ascending: false }),
      ]);
    if (posData) positions = posData as Position[];
    if (meetData) meetings = meetData as Meeting[];
    if (projData) projects = projData as Project[];
  }

  const typedStories = (stories || []) as Story[];

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Community Header */}
      <div className="bg-gray-900 text-white py-16 px-8 md:px-24 mb-12">
        <div className="max-w-6xl mx-auto">
          <Link
            href="/explore"
            className="text-gray-400 hover:text-white text-sm font-medium mb-4 inline-block tracking-wide"
          >
            &larr; BACK TO KNOWLEDGE MAP
          </Link>

          {/* Upward Position Trail */}
          {ancestralPath.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300 mb-4">
              {ancestralPath.map((ancestor, idx) => (
                <div key={ancestor.id} className="flex items-center gap-2">
                  {ancestor.id === node.id ? (
                    <span className="font-bold text-blue-300">
                      {ancestor.name}
                    </span>
                  ) : (
                    <Link
                      href={`/explore/${ancestor.slug}`}
                      className="hover:text-white hover:underline"
                    >
                      {ancestor.name}
                    </Link>
                  )}
                  {idx < ancestralPath.length - 1 && (
                    <span className="text-gray-500">&rarr;</span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 mb-2">
            <h1 className="text-4xl md:text-5xl font-bold">{node.name}</h1>
            <span className="px-3 py-1 bg-gray-800 text-gray-300 rounded-full text-sm font-semibold uppercase tracking-wider border border-gray-700">
              {node.node_type.replace(/_/g, " ")}
            </span>
          </div>
          <p className="text-gray-300 text-lg max-w-2xl mt-4">
            {(node as LineageNode).description ||
              `Welcome to the digital archive of ${node.name}. This space preserves the lineage, people, and history of this branch.`}
          </p>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-8 grid grid-cols-1 lg:grid-cols-3 gap-12">
        {/* Left Column: Structure, People, Stories, and Community Life */}
        <div className="lg:col-span-2 space-y-12">
          {/* Sub-Branches */}
          {children && children.length > 0 && (
            <section>
              <h2 className="text-2xl font-bold text-gray-900 mb-6 border-b pb-2">
                Sub-Branches
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {children.map((child) => (
                  <Link
                    href={`/explore/${child.slug}`}
                    key={child.slug}
                    className="p-4 bg-white border border-gray-200 rounded-xl hover:border-blue-400 hover:shadow-sm transition-all group"
                  >
                    <h3 className="font-bold text-gray-900 group-hover:text-blue-700">
                      {child.name}
                    </h3>
                    <p className="text-xs text-gray-500 uppercase tracking-wide mt-1">
                      {child.node_type.replace(/_/g, " ")}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Oral Histories & Stories */}
          <section>
            <div className="flex justify-between items-center mb-6 border-b pb-2">
              <h2 className="text-2xl font-bold text-gray-900">
                Stories &amp; Oral History
              </h2>
              <Link
                href="/stories"
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                Add Story +
              </Link>
            </div>
            {typedStories.length === 0 ? (
              <p className="text-gray-500 italic bg-white p-6 rounded-xl border border-gray-100">
                No stories have been linked to {node.name} yet.
              </p>
            ) : (
              <div className="space-y-4">
                {typedStories.map((story) => {
                  const author = unwrapRelation(story.profiles);
                  return (
                    <Link
                      key={story.id}
                      href={`/stories/${story.id}`}
                      className="block p-5 bg-white border border-gray-200 rounded-xl hover:border-blue-400 transition-colors"
                    >
                      <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
                        {story.story_type.replace(/_/g, " ")}
                      </span>
                      <h3 className="text-lg font-bold text-gray-900 mt-1">
                        {story.title}
                      </h3>
                      <p className="text-xs text-gray-500 mt-2">
                        Preserved by{" "}
                        {author?.display_name || "Community Member"} •{" "}
                        {new Date(story.created_at).toLocaleDateString()}
                      </p>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* Community Life & Governance */}
          <section>
            <h2 className="text-2xl font-bold text-gray-900 mb-6 border-b pb-2">
              Community Life
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Leadership */}
              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <span className="w-2 h-2 bg-blue-600 rounded-full"></span>{" "}
                  Leadership
                </h3>
                {positions.length === 0 ? (
                  <p className="text-sm text-gray-500 italic">
                    No leadership records available.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {positions.map((pos) => {
                      const leader = unwrapRelation(pos.people);
                      return (
                        <li key={pos.id} className="flex flex-col">
                          <span className="font-medium text-gray-900">
                            {leader?.full_name}
                          </span>
                          <span className="text-xs text-gray-500 uppercase">
                            {pos.title}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Meetings */}
              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <span className="w-2 h-2 bg-green-600 rounded-full"></span>{" "}
                  Meetings
                </h3>
                {meetings.length === 0 ? (
                  <p className="text-sm text-gray-500 italic">
                    No upcoming meetings scheduled.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {meetings.map((meet) => (
                      <li
                        key={meet.id}
                        className="flex flex-col border-l-2 border-green-200 pl-3"
                      >
                        <Link
                          href={`/meetings/${meet.id}`}
                          className="font-medium text-gray-900 hover:text-green-700 transition-colors line-clamp-1"
                        >
                          {meet.title}
                        </Link>
                        <span className="text-xs text-gray-500">
                          {new Date(meet.meeting_date).toLocaleDateString()} •{" "}
                          {meet.location || "TBD"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Active Projects */}
            <div className="mt-6 bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                <span className="w-2 h-2 bg-orange-600 rounded-full"></span>{" "}
                Active Projects
              </h3>
              {projects.length === 0 ? (
                <p className="text-sm text-gray-500 italic">
                  No active community projects.
                </p>
              ) : (
                <div className="space-y-4">
                  {projects.map((proj) => {
                    const target = proj.target_amount ?? 0;
                    const collected = proj.collected_amount ?? 0;
                    const progress =
                      target > 0
                        ? Math.min(100, (collected / target) * 100)
                        : 0;

                    return (
                      <div
                        key={proj.id}
                        className="p-4 bg-gray-50 rounded-lg border border-gray-100"
                      >
                        <div className="flex justify-between items-start mb-2">
                          <Link
                            href={`/projects/${proj.id}`}
                            className="font-bold text-gray-900 hover:text-amber-700 transition-colors"
                          >
                            {proj.title}
                          </Link>
                          {proj.status && (
                            <span className="text-xs px-2 py-1 bg-white border border-gray-200 rounded-md font-medium text-gray-600 capitalize">
                              {proj.status}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-600 mb-3 line-clamp-2">
                          {proj.description}
                        </p>
                        {target > 0 && (
                          <div className="w-full bg-gray-200 rounded-full h-1.5 mt-2">
                            <div
                              className="bg-orange-500 h-1.5 rounded-full"
                              style={{ width: `${progress}%` }}
                            ></div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Verified Members */}
          <section>
            <h2 className="text-2xl font-bold text-gray-900 mb-6 border-b pb-2">
              Verified Ancestors &amp; Members
            </h2>
            {!members || members.length === 0 ? (
              <p className="text-gray-500 italic bg-white p-6 rounded-xl border border-gray-100">
                No verified records found for this branch yet.
              </p>
            ) : (
              <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                <ul className="divide-y divide-gray-100">
                  {members.map((member, idx) => {
                    const person = unwrapRelation(member.people);
                    if (!person) return null;
                    return (
                      <li key={person.id || idx}>
                        <Link
                          href={`/people/${person.id}`}
                          className="p-4 hover:bg-gray-50 flex items-center gap-3 transition-colors"
                        >
                          <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold">
                            {person.full_name?.charAt(0)}
                          </div>
                          <span className="font-medium text-gray-900">
                            {person.full_name}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
          {/* Social Network Engine */}
          <CommunityWall nodeId={node.id} />
        </div>

        {/* Right Column: Artifacts */}
        <div className="space-y-6">
          <h2 className="text-2xl font-bold text-gray-900 mb-6 border-b pb-2">
            Historical Artifacts
          </h2>
          {!artifacts || artifacts.length === 0 ? (
            <div className="bg-white p-6 rounded-xl border border-gray-100 text-center">
              <p className="text-gray-500 text-sm mb-4">
                No artifacts have been preserved here yet.
              </p>
              <Link
                href="/museum/upload"
                className="text-sm text-blue-600 font-medium hover:underline"
              >
                Contribute to the archive &rarr;
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              {artifacts.map((artifact) => (
                <Link
                  href={`/museum/${artifact.id}`}
                  key={artifact.id}
                  className="block bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm hover:border-blue-400 transition-colors group"
                >
                  <ArtifactThumbnail
                    artifact={artifact}
                    className="h-48 w-full"
                  />
                  <div className="p-4">
                    <h3 className="font-bold text-gray-900 text-sm line-clamp-1">
                      {artifact.title}
                    </h3>
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(artifact.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CommunityHubPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading community hub...
        </div>
      }
    >
      <CommunityHubContent params={params} />
    </Suspense>
  );
}
