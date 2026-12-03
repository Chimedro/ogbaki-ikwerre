"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { checkIsReviewer } from "@/lib/auth/roles";
import {
  unwrapRelation,
  type Exhibition,
  type LineageNode,
} from "@/types/database";

type NodeOption = Pick<LineageNode, "id" | "name">;

export default function ExhibitionsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [exhibitions, setExhibitions] = useState<Exhibition[]>([]);
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isCurator, setIsCurator] = useState(false);
  const [loading, setLoading] = useState(true);

  const [typeFilter, setTypeFilter] = useState<
    "all" | "virtual_exhibition" | "digital_collection"
  >("all");
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [exhibitionType, setExhibitionType] = useState("virtual_exhibition");
  const [eraSpan, setEraSpan] = useState("");
  const [lineageNodeId, setLineageNodeId] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [description, setDescription] = useState("");
  const [isFeatured, setIsFeatured] = useState(false);

  const fetchExhibitionsData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const curator = user ? await checkIsReviewer(supabase, user.id) : false;

    const [{ data: exData }, { data: itemData }, { data: nodeData }] =
      await Promise.all([
        supabase
          .from("exhibitions")
          .select("*, lineage_nodes(name, slug), profiles(display_name)")
          .order("is_featured", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase.from("exhibition_items").select("exhibition_id"),
        supabase.from("lineage_nodes").select("id, name").order("name"),
      ]);

    const counts: Record<string, number> = {};
    (itemData ?? []).forEach((row: { exhibition_id: string }) => {
      counts[row.exhibition_id] = (counts[row.exhibition_id] || 0) + 1;
    });

    return {
      userId: user?.id ?? null,
      isCurator: curator,
      exhibitions: (exData as Exhibition[] | null) ?? [],
      counts,
      nodes: (nodeData as NodeOption[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchExhibitionsData().then((res) => {
      if (cancelled) return;
      setCurrentUserId(res.userId);
      setIsCurator(res.isCurator);
      setExhibitions(res.exhibitions);
      setItemCounts(res.counts);
      setNodes(res.nodes);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchExhibitionsData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !title.trim() || !description.trim()) return;
    setSubmitting(true);
    setFeedback(null);

    const slug = `${title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}-${Date.now().toString(36).slice(-4)}`;

    const { error } = await supabase.from("exhibitions").insert({
      title: title.trim(),
      slug,
      subtitle: subtitle.trim() || null,
      description: description.trim(),
      exhibition_type: exhibitionType,
      era_span: eraSpan.trim() || null,
      lineage_node_id: lineageNodeId || null,
      cover_image_url: coverImageUrl.trim() || null,
      curator_id: currentUserId,
      is_featured: isFeatured,
    });

    setSubmitting(false);
    if (error) {
      setFeedback(`Error creating showcase: ${error.message}`);
      return;
    }

    setTitle("");
    setSubtitle("");
    setEraSpan("");
    setLineageNodeId("");
    setCoverImageUrl("");
    setDescription("");
    setIsFeatured(false);
    setShowForm(false);
    setFeedback("Exhibition / Collection created! Open it to add archive items.");
    const res = await fetchExhibitionsData();
    setExhibitions(res.exhibitions);
    setItemCounts(res.counts);
  };

  const filtered = exhibitions.filter((ex) => {
    if (typeFilter !== "all" && ex.exhibition_type !== typeFilter) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-700 mb-2">
              Curated Living Museum Experiences
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">
              Virtual Exhibitions &amp; Digital Collections
            </h1>
            <p className="mt-2 text-gray-600 max-w-2xl">
              Walk through curated cultural exhibitions pairing archival
              photographs, historical artifacts, videos, and elders&apos; voices.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/museum"
              className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              Full Archive
            </Link>
            {isCurator && (
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
              >
                {showForm ? "Close Form" : "+ Curate Exhibition"}
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {feedback}
          </div>
        )}

        {showForm && isCurator && (
          <form
            onSubmit={handleCreate}
            className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4"
          >
            <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
              Curate a Virtual Exhibition or Digital Collection
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Elders & Founders of Worlu"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Format
                </label>
                <select
                  value={exhibitionType}
                  onChange={(e) => setExhibitionType(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                >
                  <option value="virtual_exhibition">Virtual Exhibition</option>
                  <option value="digital_collection">Digital Collection</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Subtitle / Theme
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="A guided showcase of visual memory"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Time Span / Era
                </label>
                <input
                  type="text"
                  value={eraSpan}
                  onChange={(e) => setEraSpan(e.target.value)}
                  placeholder="e.g., 1920 – Present"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Focus Community / Branch
                </label>
                <select
                  value={lineageNodeId}
                  onChange={(e) => setLineageNodeId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                >
                  <option value="">Pan-Iwhuruohna Showcase</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Cover Image URL (Optional)
                </label>
                <input
                  type="url"
                  value={coverImageUrl}
                  onChange={(e) => setCoverImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Curator Introduction *
              </label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Introduce what visitors will discover in this exhibition..."
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="rounded border-gray-300"
              />
              Feature this exhibition at the top
            </label>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-gray-900 px-5 py-2 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {submitting ? "Creating..." : "Publish Showcase"}
              </button>
            </div>
          </form>
        )}

        {/* Filter Tabs */}
        <div className="inline-flex bg-gray-200/70 p-1 rounded-xl text-sm font-semibold">
          <button
            type="button"
            onClick={() => setTypeFilter("all")}
            className={`px-4 py-2 rounded-lg ${
              typeFilter === "all" ? "bg-white text-gray-900 shadow-xs" : "text-gray-600"
            }`}
          >
            All ({exhibitions.length})
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter("virtual_exhibition")}
            className={`px-4 py-2 rounded-lg ${
              typeFilter === "virtual_exhibition"
                ? "bg-white text-gray-900 shadow-xs"
                : "text-gray-600"
            }`}
          >
            Virtual Exhibitions
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter("digital_collection")}
            className={`px-4 py-2 rounded-lg ${
              typeFilter === "digital_collection"
                ? "bg-white text-gray-900 shadow-xs"
                : "text-gray-600"
            }`}
          >
            Digital Collections
          </button>
        </div>

        {loading ? (
          <div className="py-16 text-center text-gray-500">
            Loading exhibitions...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center space-y-2">
            <p className="font-semibold text-gray-700">
              No exhibitions or collections published yet.
            </p>
            <p className="text-sm text-gray-500">
              Curators and administrators can create themed exhibitions and
              digital collections combining artifacts and oral histories.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {filtered.map((ex) => {
              const node = unwrapRelation(ex.lineage_nodes);
              const curator = unwrapRelation(ex.profiles);
              const count = itemCounts[ex.id] || 0;

              return (
                <Link
                  key={ex.id}
                  href={`/exhibitions/${ex.id}`}
                  className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col group"
                >
                  <div className="h-52 bg-gradient-to-br from-gray-900 via-amber-950 to-gray-900 relative overflow-hidden flex items-end p-6">
                    {ex.cover_image_url && (
                      <img
                        src={ex.cover_image_url}
                        alt={ex.title}
                        className="absolute inset-0 w-full h-full object-cover opacity-55 group-hover:scale-105 transition-transform duration-300"
                      />
                    )}
                    <div className="relative z-10 text-white space-y-1">
                      <div className="flex flex-wrap gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500 text-gray-950">
                          {ex.exhibition_type === "digital_collection"
                            ? "Digital Collection"
                            : "Virtual Exhibition"}
                        </span>
                        {ex.era_span && (
                          <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-black/60 text-amber-200">
                            {ex.era_span}
                          </span>
                        )}
                      </div>
                      <h2 className="text-2xl font-bold leading-tight">
                        {ex.title}
                      </h2>
                    </div>
                  </div>

                  <div className="p-6 flex flex-col flex-grow justify-between space-y-4">
                    <div className="space-y-2">
                      {ex.subtitle && (
                        <p className="text-sm font-semibold text-amber-800">
                          {ex.subtitle}
                        </p>
                      )}
                      <p className="text-sm text-gray-600 line-clamp-3">
                        {ex.description}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                      <span>
                        {node?.name ? node.name : "All Iwhuruohna"} •{" "}
                        {count} {count === 1 ? "item" : "items"}
                      </span>
                      <span className="font-semibold text-blue-700">
                        {curator?.display_name
                          ? `Curated by ${curator.display_name}`
                          : "Enter Exhibition →"}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
