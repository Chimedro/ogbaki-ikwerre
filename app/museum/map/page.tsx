"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Artifact, LineageNode, Story } from "@/types/database";

type AtlasArtifact = Pick<
  Artifact,
  "id" | "title" | "artifact_type" | "file_url" | "era_label" | "lineage_node_id"
>;
type AtlasStory = Pick<
  Story,
  "id" | "title" | "story_type" | "audio_url" | "lineage_node_id"
>;

export default function InteractiveCulturalMapPage() {
  const supabase = useMemo(() => createClient(), []);
  const [nodes, setNodes] = useState<LineageNode[]>([]);
  const [artifacts, setArtifacts] = useState<AtlasArtifact[]>([]);
  const [stories, setStories] = useState<AtlasStory[]>([]);
  const [peopleCounts, setPeopleCounts] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchAtlasData = useCallback(async () => {
    const [{ data: nodeData }, { data: artData }, { data: storyData }, { data: memData }] =
      await Promise.all([
        supabase.from("lineage_nodes").select("*").order("name", { ascending: true }),
        supabase
          .from("artifacts")
          .select("id, title, artifact_type, file_url, era_label, lineage_node_id")
          .eq("status", "published"),
        supabase
          .from("stories")
          .select("id, title, story_type, audio_url, lineage_node_id"),
        supabase.from("person_lineage_memberships").select("lineage_node_id"),
      ]);

    const pCounts: Record<string, number> = {};
    (memData ?? []).forEach((m: { lineage_node_id: string }) => {
      pCounts[m.lineage_node_id] = (pCounts[m.lineage_node_id] || 0) + 1;
    });

    const nodeList = (nodeData as LineageNode[] | null) ?? [];
    const rootNode = nodeList.find((n) => !n.parent_id) ?? nodeList[0] ?? null;

    return {
      nodes: nodeList,
      artifacts: (artData as AtlasArtifact[] | null) ?? [],
      stories: (storyData as AtlasStory[] | null) ?? [],
      peopleCounts: pCounts,
      initialSelectedId: rootNode?.id ?? null,
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchAtlasData().then((res) => {
      if (cancelled) return;
      setNodes(res.nodes);
      setArtifacts(res.artifacts);
      setStories(res.stories);
      setPeopleCounts(res.peopleCounts);
      setSelectedId(res.initialSelectedId);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchAtlasData]);

  const nodeById = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes]
  );

  const selectedNode = selectedId ? nodeById.get(selectedId) ?? null : null;

  const breadcrumb = useMemo(() => {
    const chain: LineageNode[] = [];
    const seen = new Set<string>();
    let cur = selectedNode;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.parent_id ? nodeById.get(cur.parent_id) ?? null : null;
    }
    return chain;
  }, [selectedNode, nodeById]);

  const childrenOfSelected = useMemo(() => {
    if (!selectedNode) return [];
    return nodes.filter((n) => n.parent_id === selectedNode.id);
  }, [nodes, selectedNode]);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return nodes.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.node_type.toLowerCase().includes(q)
    );
  }, [nodes, search]);

  const selectedArtifacts = selectedNode
    ? artifacts.filter((a) => a.lineage_node_id === selectedNode.id)
    : [];
  const selectedStories = selectedNode
    ? stories.filter((s) => s.lineage_node_id === selectedNode.id)
    : [];

  const getCountsForNode = (id: string) => ({
    artifacts: artifacts.filter((a) => a.lineage_node_id === id).length,
    stories: stories.filter((s) => s.lineage_node_id === id).length,
    people: peopleCounts[id] || 0,
    subBranches: nodes.filter((n) => n.parent_id === id).length,
  });

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-700 mb-2">
              Walk Through Iwhuruohna
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">
              Interactive Cultural Map
            </h1>
            <p className="mt-2 text-gray-600 max-w-2xl">
              Navigate visually across clans, villages, communities, families,
              and kitchens to discover where artifacts, elders&apos; voices, and
              histories live.
            </p>
          </div>
          <div className="flex gap-3">
            <Link
              href="/museum"
              className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              Museum Gallery
            </Link>
            <Link
              href="/exhibitions"
              className="rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
            >
              Exhibitions
            </Link>
          </div>
        </div>

        {/* Search Atlas */}
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs space-y-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Jump directly to any clan, village, community, family, or kitchen..."
            className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-black focus:border-blue-600 focus:outline-none"
          />
          {searchResults.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {searchResults.slice(0, 14).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(n.id);
                    setSearch("");
                  }}
                  className="px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  {n.name} ({n.node_type.replace(/_/g, " ")})
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-16 text-center text-gray-500">
            Mapping Iwhuruohna cultural branches...
          </div>
        ) : !selectedNode ? (
          <div className="bg-white p-12 rounded-2xl border border-gray-200 text-center text-gray-500">
            No lineage map nodes available yet.
          </div>
        ) : (
          <div className="space-y-8">
            {/* Interactive Breadcrumb Trail */}
            <div className="flex flex-wrap items-center gap-2 bg-gray-900 text-white px-5 py-3.5 rounded-2xl text-sm">
              <span className="text-xs uppercase tracking-wider text-amber-300 font-bold mr-2">
                Cultural Path:
              </span>
              {breadcrumb.map((node, idx) => (
                <span key={node.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(node.id)}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      node.id === selectedNode.id
                        ? "bg-amber-500 text-gray-950 font-bold"
                        : "hover:bg-white/10 text-gray-200"
                    }`}
                  >
                    {node.name}
                  </button>
                  {idx < breadcrumb.length - 1 && (
                    <span className="text-gray-500">&rarr;</span>
                  )}
                </span>
              ))}
            </div>

            {/* Selected Cultural Node Stage */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-1 bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-5">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-50 text-blue-800">
                    {selectedNode.node_type.replace(/_/g, " ")}
                  </span>
                  <h2 className="text-3xl font-extrabold text-gray-900 mt-3">
                    {selectedNode.name}
                  </h2>
                  {selectedNode.description && (
                    <p className="text-sm text-gray-600 mt-2 leading-relaxed">
                      {selectedNode.description}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-100">
                    <div className="text-xl font-extrabold text-amber-900">
                      {selectedArtifacts.length}
                    </div>
                    <div className="text-xs text-amber-700">Artifacts</div>
                  </div>
                  <div className="p-3 rounded-xl bg-green-50 border border-green-100">
                    <div className="text-xl font-extrabold text-green-900">
                      {selectedStories.length}
                    </div>
                    <div className="text-xs text-green-700">Stories</div>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-100">
                    <div className="text-xl font-extrabold text-blue-900">
                      {peopleCounts[selectedNode.id] || 0}
                    </div>
                    <div className="text-xs text-blue-700">Members</div>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-100 border border-gray-200">
                    <div className="text-xl font-extrabold text-gray-900">
                      {childrenOfSelected.length}
                    </div>
                    <div className="text-xs text-gray-600">Sub-Branches</div>
                  </div>
                </div>

                <Link
                  href={`/explore/${selectedNode.slug}`}
                  className="block w-full text-center rounded-xl bg-gray-900 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
                >
                  Enter {selectedNode.name} Community Hub &rarr;
                </Link>
              </div>

              {/* Sub-branches Map Grid */}
              <div className="lg:col-span-2 space-y-4">
                <h3 className="text-xl font-bold text-gray-900">
                  Descendants &amp; Branches Inside {selectedNode.name}
                </h3>
                {childrenOfSelected.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
                    You have reached a foundational branch ({selectedNode.name}
                    ). Explore its artifacts and stories below or step back via
                    the Cultural Path above.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {childrenOfSelected.map((child) => {
                      const stats = getCountsForNode(child.id);
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => setSelectedId(child.id)}
                          className="text-left bg-white p-5 rounded-2xl border border-gray-200 shadow-xs hover:border-amber-400 hover:shadow-md transition-all space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-lg text-gray-900">
                              {child.name}
                            </span>
                            <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                              {child.node_type.replace(/_/g, " ")}
                            </span>
                          </div>
                          {child.description && (
                            <p className="text-xs text-gray-500 line-clamp-2">
                              {child.description}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-3 pt-2 text-[11px] font-medium text-gray-600">
                            <span>🌿 {stats.subBranches} branches</span>
                            <span>🏺 {stats.artifacts} items</span>
                            <span>📖 {stats.stories} stories</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Branch Museum Items & Oral Stories */}
                {(selectedArtifacts.length > 0 || selectedStories.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    {selectedArtifacts.length > 0 && (
                      <div className="bg-white p-5 rounded-2xl border border-gray-200 space-y-3">
                        <h4 className="font-bold text-gray-900 text-sm uppercase tracking-wide">
                          Museum Items ({selectedArtifacts.length})
                        </h4>
                        <div className="space-y-2">
                          {selectedArtifacts.slice(0, 4).map((a) => (
                            <Link
                              key={a.id}
                              href={`/museum/${a.id}`}
                              className="block p-2.5 rounded-xl bg-gray-50 hover:bg-amber-50 border border-gray-100 text-sm font-medium text-gray-900"
                            >
                              {a.title}{" "}
                              <span className="text-xs text-gray-500">
                                ({a.artifact_type || "photograph"})
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                    {selectedStories.length > 0 && (
                      <div className="bg-white p-5 rounded-2xl border border-gray-200 space-y-3">
                        <h4 className="font-bold text-gray-900 text-sm uppercase tracking-wide">
                          Oral &amp; Audio Stories ({selectedStories.length})
                        </h4>
                        <div className="space-y-2">
                          {selectedStories.slice(0, 4).map((s) => (
                            <Link
                              key={s.id}
                              href={`/stories/${s.id}`}
                              className="block p-2.5 rounded-xl bg-gray-50 hover:bg-blue-50 border border-gray-100 text-sm font-medium text-gray-900"
                            >
                              {s.audio_url ? "🎙 " : ""}
                              {s.title}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
