import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import PersonEditor from "@/components/people/PersonEditor";
import ArtifactThumbnail from "@/components/museum/ArtifactThumbnail";
import SuggestCorrectionBox from "@/components/archive/SuggestCorrectionBox";
import FamilyTreeCanvas from "@/components/lineage/FamilyTreeCanvas";
import { checkIsReviewer } from "@/lib/auth/roles";
import { unwrapRelation, type LineageNode, type Person } from "@/types/database";

function getInverseRelationLabel(type: string): string {
  switch (type) {
    case "father":
    case "mother":
    case "parent_of":
      return "Child";
    case "child":
    case "child_of":
      return "Parent";
    case "spouse":
    case "spouse_of":
      return "Spouse";
    case "sibling":
    case "sibling_of":
      return "Sibling";
    default:
      return type.replace(/_/g, " ");
  }
}

async function PersonProfileContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: person, error: personError },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("people").select("*").eq("id", id).single(),
  ]);

  if (personError || !person) {
    notFound();
  }

  const isOwner =
    Boolean(user) &&
    (person.created_by === user?.id || person.profile_id === user?.id);
  const isReviewer = user ? await checkIsReviewer(supabase, user.id) : false;
  const canEdit = isOwner || isReviewer;
  const isHistorical =
    person.is_living === false || Boolean(person.date_of_death);
  const canViewBirthDate = isHistorical || canEdit;

  // Fetch verified lineage memberships, all nodes for full ancestral path, and kinship relationships
  const [
    { data: memberships },
    { data: allNodes },
    { data: relsAsPerson },
    { data: relsAsRelative },
  ] = await Promise.all([
    supabase
      .from("person_lineage_memberships")
      .select("lineage_node_id, membership_type, lineage_nodes(id, name, slug, node_type)")
      .eq("person_id", person.id)
      .eq("status", "verified"),
    supabase.from("lineage_nodes").select("id, parent_id, name, slug, node_type"),
    supabase
      .from("person_relationships")
      .select(
        "id, relationship_type, relative:people!person_relationships_related_person_id_fkey(id, full_name)",
      )
      .eq("person_id", person.id),
    supabase
      .from("person_relationships")
      .select(
        "id, relationship_type, person:people!person_relationships_person_id_fkey(id, full_name)",
      )
      .eq("related_person_id", person.id),
  ]);

  const nodeMap = new Map(
    ((allNodes || []) as LineageNode[]).map((n) => [n.id, n]),
  );

  const membershipNodeIds = (memberships || [])
    .map((m) => m.lineage_node_id)
    .filter(Boolean);

  // Fetch community stories & artifacts connected to their verified lineage nodes
  const [{ data: relatedStories }, { data: relatedArtifacts }] =
    membershipNodeIds.length > 0
      ? await Promise.all([
          supabase
            .from("stories")
            .select("id, title, story_type, created_at")
            .in("lineage_node_id", membershipNodeIds)
            .order("created_at", { ascending: false })
            .limit(4),
          supabase
            .from("artifacts")
            .select("id, title, artifact_type, file_url, external_media_url")
            .in("lineage_node_id", membershipNodeIds)
            .eq("status", "published")
            .order("created_at", { ascending: false })
            .limit(4),
        ])
      : [{ data: [] }, { data: [] }];

  const relationships = [
    ...(relsAsPerson || []).map((r) => ({
      key: `as-person-${r.id}`,
      type: r.relationship_type.replace(/_/g, " "),
      relative: unwrapRelation(r.relative),
    })),
    ...(relsAsRelative || []).map((r) => ({
      key: `as-relative-${r.id}`,
      type: getInverseRelationLabel(r.relationship_type),
      relative: unwrapRelation(r.person),
    })),
  ].filter((rel) => rel.relative !== null);

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Profile Header */}
      <div className="bg-gray-900 text-white py-16 px-8 md:px-24 mb-12">
        <div className="max-w-4xl mx-auto">
          <Link
            href="/people"
            className="text-gray-400 hover:text-white text-sm font-medium mb-6 inline-block tracking-wide"
          >
            &larr; BACK TO PEOPLE DIRECTORY
          </Link>
          <div className="flex items-center gap-6">
            <div className="w-24 h-24 rounded-full bg-blue-800 border-4 border-gray-800 flex items-center justify-center text-blue-200 font-bold text-4xl shadow-lg flex-shrink-0">
              {person.full_name.charAt(0)}
            </div>
            <div>
              <h1 className="text-4xl md:text-5xl font-bold">
                {person.full_name}
              </h1>
              <div className="flex flex-wrap items-center gap-3 mt-2 text-sm text-gray-300">
                {person.gender && (
                  <span className="capitalize">{person.gender}</span>
                )}
                <span className="px-2.5 py-0.5 bg-gray-800 border border-gray-700 rounded-full text-xs">
                  {isHistorical ? "Historical / Ancestor" : "Living Member"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-8 grid grid-cols-1 md:grid-cols-3 gap-12">
        {/* Main Column: Biography & Related History */}
        <div className="md:col-span-2 space-y-8">
          <section className="bg-white p-8 rounded-xl border border-gray-200 shadow-sm">
            <h2 className="text-2xl font-bold text-gray-900 mb-6 border-b pb-2">
              Biography
            </h2>
            {person.biography ? (
              <div className="prose prose-blue max-w-none text-gray-700 whitespace-pre-wrap">
                {person.biography}
              </div>
            ) : (
              <p className="text-gray-500 italic">
                No biographical history has been recorded for this individual
                yet.
              </p>
            )}

            {(canViewBirthDate && person.date_of_birth) ||
            person.date_of_death ? (
              <div className="mt-8 pt-6 border-t border-gray-100 flex gap-8 text-sm text-gray-600">
                {canViewBirthDate && person.date_of_birth && (
                  <div>
                    <span className="block font-semibold text-gray-900 mb-1">
                      Born
                    </span>
                    {new Date(person.date_of_birth).toLocaleDateString()}
                  </div>
                )}
                {person.date_of_death && (
                  <div>
                    <span className="block font-semibold text-gray-900 mb-1">
                      Passed
                    </span>
                    {new Date(person.date_of_death).toLocaleDateString()}
                  </div>
                )}
              </div>
            ) : (
              person.date_of_birth && (
                <p className="mt-6 pt-4 border-t border-gray-100 text-xs text-gray-400">
                  Personal birth details are kept private for living members.
                </p>
              )
            )}

            {canEdit && <PersonEditor person={person as Person} />}
          </section>

          <FamilyTreeCanvas
            rootPersonId={person.id}
            title={`Family Tree of ${person.full_name}`}
          />

          {/* Community Stories */}
          {relatedStories && relatedStories.length > 0 && (
            <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
              <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
                Community Stories &amp; History
              </h2>
              <ul className="space-y-3">
                {relatedStories.map((story) => (
                  <li key={story.id}>
                    <Link
                      href={`/stories/${story.id}`}
                      className="flex justify-between items-center p-3 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      <div>
                        <p className="font-semibold text-gray-900 text-sm">
                          {story.title}
                        </p>
                        <p className="text-xs text-blue-600 uppercase">
                          {story.story_type.replace(/_/g, " ")}
                        </p>
                      </div>
                      <span className="text-xs text-gray-400">Read &rarr;</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Community Artifacts */}
          {relatedArtifacts && relatedArtifacts.length > 0 && (
            <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
              <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
                Related Archive Items
              </h2>
              <div className="grid grid-cols-2 gap-4">
                {relatedArtifacts.map((artifact) => (
                  <Link
                    key={artifact.id}
                    href={`/museum/${artifact.id}`}
                    className="relative h-36 rounded-lg overflow-hidden border border-gray-200 group"
                  >
                    <ArtifactThumbnail
                      artifact={artifact}
                      className="w-full h-full"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                    <p className="pointer-events-none absolute bottom-2 left-3 right-3 text-white text-xs font-semibold line-clamp-1">
                      {artifact.title}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <SuggestCorrectionBox
            recordType="person"
            recordId={person.id}
            recordTitle={person.full_name}
          />
        </div>

        {/* Sidebar: Connections */}
        <div className="space-y-8">
          {/* Community Memberships + Ancestral Path */}
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900 mb-4 border-b pb-2">
              Verified Lineage
            </h2>
            {!memberships || memberships.length === 0 ? (
              <p className="text-sm text-gray-500 italic">
                No verified lineage connections.
              </p>
            ) : (
              <ul className="space-y-4">
                {memberships.map((m, idx) => {
                  const node = unwrapRelation(m.lineage_nodes);
                  if (!node) return null;

                  // Build upward path
                  const path: LineageNode[] = [];
                  const visited = new Set<string>();
                  let cursor: LineageNode | undefined = nodeMap.get(
                    m.lineage_node_id,
                  );
                  while (cursor && !visited.has(cursor.id)) {
                    visited.add(cursor.id);
                    path.unshift(cursor);
                    cursor = cursor.parent_id
                      ? nodeMap.get(cursor.parent_id)
                      : undefined;
                  }

                  return (
                    <li key={node.slug || idx} className="space-y-1">
                      <Link
                        href={`/explore/${node.slug}`}
                        className="group flex flex-col"
                      >
                        <span className="font-semibold text-gray-900 group-hover:text-blue-600 transition-colors">
                          {node.name}
                        </span>
                        <span className="text-xs text-gray-500 uppercase tracking-wide">
                          {node.node_type.replace(/_/g, " ")} •{" "}
                          {m.membership_type.replace(/_/g, " ")}
                        </span>
                      </Link>
                      {path.length > 1 && (
                        <p className="text-xs text-gray-500">
                          {path.map((p) => p.name).join(" → ")}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Kinship Network */}
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900 mb-4 border-b pb-2">
              Kinship Network
            </h2>
            {relationships.length === 0 ? (
              <p className="text-sm text-gray-500 italic">
                No family connections mapped.
              </p>
            ) : (
              <ul className="space-y-3">
                {relationships.map((rel) => {
                  if (!rel.relative) return null;
                  return (
                    <li key={rel.key} className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 text-xs font-bold flex-shrink-0">
                        {rel.relative.full_name?.charAt(0)}
                      </div>
                      <div className="flex flex-col">
                        <Link
                          href={`/people/${rel.relative.id}`}
                          className="text-sm font-medium text-gray-900 hover:text-blue-600"
                        >
                          {rel.relative.full_name}
                        </Link>
                        <span className="text-xs text-gray-500 capitalize">
                          {rel.type}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default function PersonProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading profile...
        </div>
      }
    >
      <PersonProfileContent params={params} />
    </Suspense>
  );
}
