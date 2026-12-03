"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { checkIsReviewer } from "@/lib/auth/roles";
import {
  unwrapRelation,
  type LineageNode,
  type TimelineEvent,
} from "@/types/database";

type NodeOption = Pick<LineageNode, "id" | "name">;

const ERAS = [
  { value: "ancestral_origins", label: "Ancestral Origins & Founders" },
  { value: "pre_colonial", label: "Pre-Colonial Era" },
  { value: "colonial_era", label: "Colonial Era (1900–1959)" },
  { value: "post_independence", label: "Post-Independence (1960–1999)" },
  { value: "modern", label: "Modern & Living Present (2000+)" },
];

const ERA_BADGE: Record<string, string> = {
  ancestral_origins: "bg-amber-100 text-amber-900",
  pre_colonial: "bg-orange-100 text-orange-900",
  colonial_era: "bg-slate-200 text-slate-800",
  post_independence: "bg-green-100 text-green-800",
  modern: "bg-blue-100 text-blue-800",
};

export default function HistoricalTimelinePage() {
  const supabase = useMemo(() => createClient(), []);
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isReviewer, setIsReviewer] = useState(false);
  const [loading, setLoading] = useState(true);

  const [eraFilter, setEraFilter] = useState("all");
  const [nodeFilter, setNodeFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [yearLabel, setYearLabel] = useState("");
  const [sortYear, setSortYear] = useState("");
  const [era, setEra] = useState("modern");
  const [lineageNodeId, setLineageNodeId] = useState("");
  const [summary, setSummary] = useState("");

  const fetchTimelineData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const reviewer = user ? await checkIsReviewer(supabase, user.id) : false;

    const [{ data: tlData }, { data: nodeData }] = await Promise.all([
      supabase
        .from("timeline_events")
        .select(
          "*, lineage_nodes(name, slug), artifacts(id, title), stories(id, title)"
        )
        .order("sort_year", { ascending: true }),
      supabase.from("lineage_nodes").select("id, name").order("name"),
    ]);

    return {
      userId: user?.id ?? null,
      reviewer,
      events: (tlData as TimelineEvent[] | null) ?? [],
      nodes: (nodeData as NodeOption[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchTimelineData().then((res) => {
      if (cancelled) return;
      setCurrentUserId(res.userId);
      setIsReviewer(res.reviewer);
      setEvents(res.events);
      setNodes(res.nodes);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchTimelineData]);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !title.trim() || !yearLabel.trim() || !summary.trim()) {
      return;
    }

    const parsedYear = parseInt(sortYear, 10);
    if (Number.isNaN(parsedYear)) {
      setFeedback("Error: Please enter a numeric sort year (e.g., 1890 or 1975).");
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    const { error } = await supabase.from("timeline_events").insert({
      title: title.trim(),
      year_label: yearLabel.trim(),
      sort_year: parsedYear,
      era,
      summary: summary.trim(),
      lineage_node_id: lineageNodeId || null,
      created_by: currentUserId,
      status: "published",
    });

    setSubmitting(false);
    if (error) {
      setFeedback(`Error adding milestone: ${error.message}`);
    } else {
      setTitle("");
      setYearLabel("");
      setSortYear("");
      setSummary("");
      setLineageNodeId("");
      setShowForm(false);
      setFeedback("Historical milestone added to the Iwhuruohna timeline.");
      const res = await fetchTimelineData();
      setEvents(res.events);
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase
      .from("timeline_events")
      .delete()
      .eq("id", id);
    if (!error) {
      setEvents((prev) => prev.filter((ev) => ev.id !== id));
    }
  };

  const filtered = events.filter((ev) => {
    if (eraFilter !== "all" && ev.era !== eraFilter) return false;
    if (nodeFilter !== "all" && ev.lineage_node_id !== nodeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      ev.title.toLowerCase().includes(q) ||
      ev.summary.toLowerCase().includes(q) ||
      ev.year_label.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-700 mb-2">
              Living Museum Chronology
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">
              Historical Timeline of Iwhuruohna
            </h1>
            <p className="mt-2 text-gray-600 max-w-2xl">
              Trace pivotal events from ancestral origins and community
              foundings to modern community milestones.
            </p>
          </div>
          {currentUserId ? (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 shrink-0"
            >
              {showForm ? "Close Form" : "+ Add Historical Event"}
            </button>
          ) : (
            <Link
              href="/auth"
              className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50 shrink-0"
            >
              Sign in to Contribute
            </Link>
          )}
        </div>

        {feedback && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {feedback}
          </div>
        )}

        {showForm && currentUserId && (
          <form
            onSubmit={handleAddMilestone}
            className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4"
          >
            <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
              Record a Historical Milestone
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Event / Milestone Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Establishment of Eliozu Market"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Historical Era
                </label>
                <select
                  value={era}
                  onChange={(e) => setEra(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                >
                  {ERAS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Display Date / Period *
                </label>
                <input
                  type="text"
                  required
                  value={yearLabel}
                  onChange={(e) => setYearLabel(e.target.value)}
                  placeholder="e.g., c. 1890 or Oct 1960"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Sort Year (Numeric, for chronology) *
                </label>
                <input
                  type="number"
                  required
                  value={sortYear}
                  onChange={(e) => setSortYear(e.target.value)}
                  placeholder="e.g., 1890"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Associated Community / Branch (Optional)
              </label>
              <select
                value={lineageNodeId}
                onChange={(e) => setLineageNodeId(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
              >
                <option value="">All Iwhuruohna</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Historical Account *
              </label>
              <textarea
                rows={3}
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe what happened, key figures involved, and lasting impact..."
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
              />
            </div>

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
                {submitting ? "Saving..." : "Add to Timeline"}
              </button>
            </div>
          </form>
        )}

        {/* Filters */}
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search historical events or years..."
            className="flex-1 rounded-xl border border-gray-300 px-3.5 py-2 text-sm text-black"
          />
          <select
            value={eraFilter}
            onChange={(e) => setEraFilter(e.target.value)}
            className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-black bg-white"
          >
            <option value="all">All Historical Eras</option>
            {ERAS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <select
            value={nodeFilter}
            onChange={(e) => setNodeFilter(e.target.value)}
            className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-black bg-white"
          >
            <option value="all">All Communities</option>
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="py-16 text-center text-gray-500">
            Loading historical timeline...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center space-y-2">
            <p className="font-semibold text-gray-700">
              No timeline events recorded yet for this filter.
            </p>
            <p className="text-sm text-gray-500">
              Contribute key dates from your community&apos;s oral history to build
              the Iwhuruohna chronology.
            </p>
          </div>
        ) : (
          <div className="relative pl-6 sm:pl-8 border-l-2 border-amber-300 space-y-8">
            {filtered.map((ev) => {
              const node = unwrapRelation(ev.lineage_nodes);
              const artifact = unwrapRelation(ev.artifacts);
              const story = unwrapRelation(ev.stories);
              const canDelete = isReviewer || ev.created_by === currentUserId;

              return (
                <div key={ev.id} className="relative">
                  <span className="absolute -left-[33px] sm:-left-[41px] top-5 w-4 h-4 rounded-full bg-amber-600 border-4 border-[#fcfaf5]" />

                  <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1 rounded-full bg-gray-900 text-amber-300 text-xs font-extrabold tracking-wide">
                          {ev.year_label}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            ERA_BADGE[ev.era] ?? "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {ERAS.find((e) => e.value === ev.era)?.label ?? ev.era}
                        </span>
                        {node?.name && node?.slug && (
                          <Link
                            href={`/explore/${node.slug}`}
                            className="text-xs font-semibold text-blue-700 hover:underline"
                          >
                            📍 {node.name}
                          </Link>
                        )}
                      </div>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(ev.id)}
                          className="text-xs text-gray-400 hover:text-red-600"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <h3 className="text-xl font-bold text-gray-900">
                      {ev.title}
                    </h3>
                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                      {ev.summary}
                    </p>

                    {(artifact || story) && (
                      <div className="flex flex-wrap gap-3 pt-2 text-xs font-semibold">
                        {artifact && (
                          <Link
                            href={`/museum/${artifact.id}`}
                            className="text-amber-800 hover:underline"
                          >
                            🏺 Related Artifact: {artifact.title} &rarr;
                          </Link>
                        )}
                        {story && (
                          <Link
                            href={`/stories/${story.id}`}
                            className="text-blue-700 hover:underline"
                          >
                            📖 Related Story: {story.title} &rarr;
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
