"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { unwrapRelation, type RecordCorrection } from "@/types/database";

const FIELD_OPTIONS: Record<
  "person" | "story" | "artifact",
  { key: string; label: string }[]
> = {
  person: [
    { key: "full_name", label: "Full Name" },
    { key: "biography", label: "Biography & History" },
    { key: "date_of_birth", label: "Date / Year of Birth" },
    { key: "date_of_death", label: "Date / Year of Death" },
    { key: "general", label: "Lineage / Relationship Detail" },
  ],
  story: [
    { key: "title", label: "Story Title" },
    { key: "content", label: "Narrative / Transcript" },
    { key: "translation", label: "English Translation" },
    { key: "speaker_name", label: "Elder / Speaker Name" },
    { key: "recorded_year", label: "Recorded Year" },
    { key: "general", label: "Other Context / Attribution" },
  ],
  artifact: [
    { key: "title", label: "Item Title" },
    { key: "description", label: "Cultural Description / People Shown" },
    { key: "era_label", label: "Era / Approximate Year" },
    { key: "location_label", label: "Location" },
    { key: "rights_holder", label: "Family / Rights Holder" },
    { key: "general", label: "Other Attribution / Context" },
  ],
};

interface SuggestCorrectionBoxProps {
  recordType: "person" | "story" | "artifact";
  recordId: string;
  recordTitle: string;
}

export default function SuggestCorrectionBox({
  recordType,
  recordId,
  recordTitle,
}: SuggestCorrectionBoxProps) {
  const supabase = useMemo(() => createClient(), []);
  const options = FIELD_OPTIONS[recordType];

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [history, setHistory] = useState<RecordCorrection[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [fieldName, setFieldName] = useState(options[0].key);
  const [suggestedValue, setSuggestedValue] = useState("");
  const [explanation, setExplanation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchCorrections = useCallback(async () => {
    const [{ data: authData }, { data: corrData }] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from("record_corrections")
        .select("*, profiles!submitted_by(display_name)")
        .eq("record_type", recordType)
        .eq("record_id", recordId)
        .order("created_at", { ascending: false }),
    ]);

    return {
      userId: authData.user?.id ?? null,
      corrections: (corrData as RecordCorrection[] | null) ?? [],
    };
  }, [supabase, recordType, recordId]);

  useEffect(() => {
    let cancelled = false;
    fetchCorrections().then((res) => {
      if (cancelled) return;
      setCurrentUserId(res.userId);
      setHistory(res.corrections);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchCorrections]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !explanation.trim()) return;
    setSubmitting(true);
    setFeedback(null);

    const fieldLabel =
      options.find((o) => o.key === fieldName)?.label ?? "Record Detail";

    const { error } = await supabase.from("record_corrections").insert({
      record_type: recordType,
      record_id: recordId,
      record_title: recordTitle,
      field_name: fieldName,
      field_label: fieldLabel,
      suggested_value: suggestedValue.trim() || null,
      explanation: explanation.trim(),
      submitted_by: currentUserId,
      status: "pending",
    });

    setSubmitting(false);
    if (error) {
      setFeedback(`Error submitting correction: ${error.message}`);
      return;
    }

    setSuggestedValue("");
    setExplanation("");
    setShowForm(false);
    setFeedback(
      "Thank you — your correction proposal has been sent to curators and elders for review."
    );
    const refreshed = await fetchCorrections();
    setHistory(refreshed.corrections);
  };

  const appliedHistory = history.filter((h) => h.status === "applied");
  const myPending = history.filter(
    (h) => h.submitted_by === currentUserId && h.status === "pending"
  );

  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3">
        <div>
          <h2 className="text-base font-bold text-gray-900">
            Stewardship &amp; Revision History
          </h2>
          <p className="text-xs text-gray-500">
            Help keep Iwhuruohna history accurate—propose corrections with
            elder testimony or historical sources.
          </p>
        </div>

        {currentUserId ? (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="shrink-0 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            {showForm ? "Cancel" : "Suggest a Correction"}
          </button>
        ) : (
          <Link
            href="/auth"
            className="shrink-0 rounded-xl border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            Sign in to Suggest Correction
          </Link>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium ${
            feedback.includes("Error")
              ? "bg-red-50 text-red-800 border border-red-200"
              : "bg-green-50 text-green-800 border border-green-200"
          }`}
        >
          {feedback}
        </div>
      )}

      {showForm && currentUserId && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-gray-50 border border-gray-200 p-4 space-y-3"
        >
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Which part of this record needs updating?
            </label>
            <select
              value={fieldName}
              onChange={(e) => setFieldName(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
            >
              {options.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Proposed Corrected Text / Value (Optional for general notes)
            </label>
            <textarea
              rows={2}
              value={suggestedValue}
              onChange={(e) => setSuggestedValue(e.target.value)}
              placeholder="Enter the exact corrected spelling, year, biography text, or attribution..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Evidence / Source / Elder Witness *
            </label>
            <textarea
              rows={2}
              required
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Explain why this change is accurate (e.g., family elder testimony, archival document)..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-gray-900 px-4 py-2 text-xs font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit for Curator Review"}
            </button>
          </div>
        </form>
      )}

      {myPending.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
          You have <strong>{myPending.length}</strong> pending correction
          proposal{myPending.length === 1 ? "" : "s"} awaiting curator review on
          this record.
        </div>
      )}

      {appliedHistory.length === 0 ? (
        <p className="text-xs text-gray-400 italic">
          No historical revisions logged on this record yet.
        </p>
      ) : (
        <div className="space-y-3">
          {appliedHistory.map((item) => {
            const author = unwrapRelation(item.profiles);
            return (
              <div
                key={item.id}
                className="rounded-xl bg-gray-50 border border-gray-200 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-gray-900">
                    ✓ Updated {item.field_label}
                  </span>
                  <span className="text-gray-400">
                    {new Date(
                      item.reviewed_at || item.created_at
                    ).toLocaleDateString()}
                    {author?.display_name ? ` • Suggested by ${author.display_name}` : ""}
                  </span>
                </div>
                <p className="text-gray-700">{item.explanation}</p>
                {item.previous_snapshot && (
                  <p className="text-[11px] text-gray-500 bg-white border border-gray-200 rounded px-2.5 py-1.5">
                    <span className="font-semibold">Previous record:</span>{" "}
                    {item.previous_snapshot}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
