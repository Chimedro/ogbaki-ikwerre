"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { unwrapRelation, type RecordCorrection } from "@/types/database";

const TABLE_FOR_TYPE: Record<"person" | "story" | "artifact", string> = {
  person: "people",
  story: "stories",
  artifact: "artifacts",
};

const ROUTE_FOR_TYPE: Record<"person" | "story" | "artifact", string> = {
  person: "/people",
  story: "/stories",
  artifact: "/museum",
};

const EDITABLE_COLUMNS = new Set([
  "full_name",
  "biography",
  "date_of_birth",
  "date_of_death",
  "title",
  "content",
  "translation",
  "speaker_name",
  "recorded_year",
  "description",
  "era_label",
  "location_label",
  "rights_holder",
]);

interface CorrectionsManagerProps {
  onPendingCountChange?: (count: number) => void;
}

export default function CorrectionsManager({
  onPendingCountChange,
}: CorrectionsManagerProps) {
  const supabase = useMemo(() => createClient(), []);
  const [corrections, setCorrections] = useState<RecordCorrection[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchCorrections = useCallback(async () => {
    const { data } = await supabase
      .from("record_corrections")
      .select("*, profiles!submitted_by(display_name)")
      .order("created_at", { ascending: false });

    return (data as RecordCorrection[] | null) ?? [];
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchCorrections().then((rows) => {
      if (cancelled) return;
      setCorrections(rows);
      onPendingCountChange?.(rows.filter((r) => r.status === "pending").length);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchCorrections, onPendingCountChange]);

  const reload = async () => {
    const rows = await fetchCorrections();
    setCorrections(rows);
    onPendingCountChange?.(rows.filter((r) => r.status === "pending").length);
  };

  const handleDecision = async (
    item: RecordCorrection,
    decision: "applied" | "rejected"
  ) => {
    setBusyId(item.id);
    setFeedback(null);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setFeedback("Error: Authentication required.");
      setBusyId(null);
      return;
    }

    let previousSnapshot: string | null = null;
    const reviewerNote = (notes[item.id] || "").trim() || null;

    if (
      decision === "applied" &&
      item.suggested_value &&
      EDITABLE_COLUMNS.has(item.field_name)
    ) {
      const targetTable = TABLE_FOR_TYPE[item.record_type];
      const { data: existingRow } = await supabase
        .from(targetTable)
        .select(item.field_name)
        .eq("id", item.record_id)
        .maybeSingle();

      if (existingRow && item.field_name in existingRow) {
        const rawPrev = (existingRow as unknown as Record<string, unknown>)[
          item.field_name
        ];
        previousSnapshot =
          rawPrev === null || rawPrev === undefined ? null : String(rawPrev);
      }

      const { error: applyError } = await supabase
        .from(targetTable)
        .update({ [item.field_name]: item.suggested_value })
        .eq("id", item.record_id);

      if (applyError) {
        setFeedback(`Error updating target record: ${applyError.message}`);
        setBusyId(null);
        return;
      }
    }

    const { error: corrError } = await supabase
      .from("record_corrections")
      .update({
        status: decision,
        previous_snapshot: previousSnapshot,
        reviewer_note: reviewerNote,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", item.id);

    if (corrError) {
      setFeedback(`Error updating correction status: ${corrError.message}`);
      setBusyId(null);
      return;
    }

    await supabase.from("notifications").insert({
      recipient_id: item.submitted_by,
      actor_id: user.id,
      type: "correction_review",
      title:
        decision === "applied"
          ? `Correction Applied: ${item.record_title}`
          : `Correction Declined: ${item.record_title}`,
      body:
        reviewerNote ||
        (decision === "applied"
          ? `Your suggested update to ${item.field_label} is now part of the archive revision history.`
          : `Curators reviewed your correction suggestion for ${item.field_label}.`),
      link_url: `${ROUTE_FOR_TYPE[item.record_type]}/${item.record_id}`,
    });

    setFeedback(
      decision === "applied"
        ? `Correction applied and logged on "${item.record_title}".`
        : `Correction on "${item.record_title}" marked declined.`
    );
    setBusyId(null);
    await reload();
  };

  const pending = corrections.filter((c) => c.status === "pending");
  const resolved = corrections.filter((c) => c.status !== "pending");

  return (
    <div className="space-y-8">
      {feedback && (
        <div
          className={`p-4 rounded-lg text-sm font-medium ${
            feedback.includes("Error")
              ? "bg-red-50 text-red-800"
              : "bg-green-50 text-green-800"
          }`}
        >
          {feedback}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-500 py-8 text-center">
          Loading correction proposals...
        </p>
      ) : pending.length === 0 ? (
        <div className="text-center p-8 bg-gray-50 rounded-xl border border-gray-200">
          <p className="text-gray-600">
            No pending record corrections to review.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {pending.map((item) => {
            const author = unwrapRelation(item.profiles);
            const recordHref = `${ROUTE_FOR_TYPE[item.record_type]}/${item.record_id}`;
            return (
              <div
                key={item.id}
                className="p-5 bg-white border border-gray-200 rounded-xl shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold uppercase">
                        {item.record_type}
                      </span>
                      <span className="text-xs font-semibold text-gray-500">
                        Field: {item.field_label}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-gray-900 mt-1">
                      <Link href={recordHref} className="hover:text-blue-700 hover:underline">
                        {item.record_title}
                      </Link>
                    </h3>
                    <p className="text-xs text-gray-500">
                      Proposed by {author?.display_name || "Community Member"} •{" "}
                      {new Date(item.created_at).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleDecision(item, "applied")}
                      className="px-4 py-2 text-xs font-semibold text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50"
                    >
                      Approve &amp; Apply
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleDecision(item, "rejected")}
                      className="px-4 py-2 text-xs font-semibold text-red-600 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>

                {item.suggested_value && (
                  <div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-sm text-blue-950">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-blue-700 block mb-1">
                      Proposed Value
                    </span>
                    <p className="whitespace-pre-wrap">{item.suggested_value}</p>
                  </div>
                )}

                <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 text-sm text-gray-700">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500 block mb-1">
                    Source / Elder Witness Explanation
                  </span>
                  <p className="whitespace-pre-wrap">{item.explanation}</p>
                </div>

                <input
                  type="text"
                  value={notes[item.id] || ""}
                  onChange={(e) =>
                    setNotes((prev) => ({
                      ...prev,
                      [item.id]: e.target.value,
                    }))
                  }
                  placeholder="Optional curator review note..."
                  className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg text-black bg-gray-50"
                />
              </div>
            );
          })}
        </div>
      )}

      {resolved.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500 border-b pb-2">
            Recent Reviewed Corrections ({resolved.length})
          </h3>
          <div className="divide-y divide-gray-100 text-xs">
            {resolved.slice(0, 10).map((r) => (
              <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                <span className="text-gray-700">
                  <strong>{r.record_title}</strong> — {r.field_label}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                    r.status === "applied"
                      ? "bg-green-100 text-green-800"
                      : "bg-red-100 text-red-700"
                  }`}
                >
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
