import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { unwrapRelation, type LineageNode } from "@/types/database";
import { getEmbeddableVideoUrl } from "@/lib/media/videoEmbed";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";
import SuggestCorrectionBox from "@/components/archive/SuggestCorrectionBox";

async function ArtifactDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: artifact, error }, { data: allNodes }] = await Promise.all([
    supabase
      .from("artifacts")
      .select(
        "id, title, description, artifact_type, file_url, external_media_url, era_label, location_label, rights_holder, visibility, status, lineage_node_id, submitted_by, created_at, lineage_nodes(id, name, slug, node_type), profiles(display_name)",
      )
      .eq("id", id)
      .single(),
    supabase.from("lineage_nodes").select("id, parent_id, name, slug, node_type"),
  ]);

  if (error || !artifact) {
    notFound();
  }

  const node = unwrapRelation(artifact.lineage_nodes);
  const contributor = unwrapRelation(artifact.profiles);
  const artType = artifact.artifact_type || "photograph";
  const mediaSrc = artifact.external_media_url || artifact.file_url;
  const embedUrl = artType === "video" ? getEmbeddableVideoUrl(mediaSrc) : null;
  const isDoc =
    artType === "document" ||
    (artifact.file_url?.toLowerCase().endsWith(".pdf") ?? false);

  // Build ancestral breadcrumb if linked to a lineage node
  const nodeMap = new Map(
    ((allNodes || []) as LineageNode[]).map((n) => [n.id, n]),
  );
  const path: LineageNode[] = [];
  const visited = new Set<string>();
  let cursor = artifact.lineage_node_id
    ? nodeMap.get(artifact.lineage_node_id)
    : undefined;
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    path.unshift(cursor);
    cursor = cursor.parent_id ? nodeMap.get(cursor.parent_id) : undefined;
  }

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-6">
      <div className="max-w-4xl mx-auto space-y-8">
        <Link
          href="/museum"
          className="text-sm font-medium text-blue-600 hover:underline inline-block"
        >
          &larr; Back to Living Museum
        </Link>

        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
          <div className="bg-gray-950 flex items-center justify-center min-h-[260px] max-h-[560px] overflow-hidden p-4">
            {artType === "video" ? (
              embedUrl ? (
                <iframe
                  src={embedUrl}
                  title={artifact.title}
                  allowFullScreen
                  className="w-full aspect-video max-h-[500px] rounded-lg"
                />
              ) : (
                <video
                  controls
                  preload="metadata"
                  src={mediaSrc}
                  className="w-full max-h-[500px] rounded-lg"
                />
              )
            ) : artType === "audio" ? (
              <div className="w-full max-w-xl bg-white rounded-xl p-6 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-green-700">
                  Archival Audio Recording
                </p>
                <LanguageAudioPlayer src={mediaSrc} />
              </div>
            ) : isDoc ? (
              <div className="text-center text-white space-y-3 py-10">
                <div className="text-4xl">📜</div>
                <p className="text-sm text-gray-300">
                  Archival Document ({artifact.era_label || "Undated"})
                </p>
                <a
                  href={mediaSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block rounded-lg bg-white px-5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-100"
                >
                  Open Document in New Tab &rarr;
                </a>
              </div>
            ) : (
              <img
                src={artifact.file_url}
                alt={artifact.title}
                className="w-full max-h-[540px] object-contain"
              />
            )}
          </div>

          <div className="p-8 space-y-6">
            {artifact.status && artifact.status !== "published" && (
              <div
                className={`rounded-xl px-4 py-3 text-xs font-semibold ${
                  artifact.status === "rejected"
                    ? "bg-red-50 border border-red-200 text-red-800"
                    : "bg-amber-50 border border-amber-200 text-amber-900"
                }`}
              >
                {artifact.status === "pending"
                  ? "Pending Curator Review — visible only to you and museum curators until approved."
                  : "Not Published — marked rejected during curation review."}
              </div>
            )}
            <div>
              {node && (
                <div className="flex flex-wrap gap-2 mb-3">
                  <Link
                    href={`/explore/${node.slug}`}
                    className="inline-block px-3 py-1 bg-blue-50 border border-blue-100 text-blue-800 text-xs font-semibold rounded-full uppercase tracking-wide hover:bg-blue-100"
                  >
                    {node.name} ({node.node_type.replace(/_/g, " ")})
                  </Link>
                  {artifact.visibility && artifact.visibility !== "public" && (
                    <span className="inline-block px-3 py-1 bg-purple-50 border border-purple-200 text-purple-800 text-xs font-semibold rounded-full">
                      {artifact.visibility === "community"
                        ? "Verified Community Members Only"
                        : "Ogbaki Members Only"}
                    </span>
                  )}
                  {artifact.era_label && (
                    <span className="inline-block px-3 py-1 bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold rounded-full">
                      Era: {artifact.era_label}
                    </span>
                  )}
                  {artifact.location_label && (
                    <span className="inline-block px-3 py-1 bg-gray-100 text-gray-700 text-xs font-medium rounded-full">
                      📍 {artifact.location_label}
                    </span>
                  )}
                </div>
              )}
              <h1 className="text-3xl font-bold text-gray-900">
                {artifact.title}
              </h1>
              {path.length > 1 && (
                <p className="text-xs text-gray-500 mt-2">
                  Lineage Path:{" "}
                  {path.map((p, idx) => (
                    <span key={p.id}>
                      <Link
                        href={`/explore/${p.slug}`}
                        className="hover:text-blue-600 hover:underline"
                      >
                        {p.name}
                      </Link>
                      {idx < path.length - 1 ? " → " : ""}
                    </span>
                  ))}
                </p>
              )}
            </div>

            {artifact.description ? (
              <div className="prose prose-sm max-w-none text-gray-700 whitespace-pre-wrap">
                {artifact.description}
              </div>
            ) : (
              <p className="text-sm text-gray-500 italic">
                No story or contextual description added for this artifact yet.
              </p>
            )}

            <div className="pt-6 border-t border-gray-100 flex flex-wrap justify-between items-center gap-4 text-xs text-gray-500">
              <div className="space-y-1">
                <span>
                  Preserved by{" "}
                  <strong className="text-gray-700">
                    {contributor?.display_name || "Community Member"}
                  </strong>
                </span>
                {artifact.rights_holder && (
                  <p>Rights / Archive Attribution: {artifact.rights_holder}</p>
                )}
              </div>
              <span>
                Added on {new Date(artifact.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>

        <SuggestCorrectionBox
          recordType="artifact"
          recordId={artifact.id}
          recordTitle={artifact.title}
        />
      </div>
    </div>
  );
}

export default function ArtifactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading artifact...
        </div>
      }
    >
      <ArtifactDetailContent params={params} />
    </Suspense>
  );
}
