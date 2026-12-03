"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { checkIsReviewer } from "@/lib/auth/roles";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";
import ArtifactThumbnail from "@/components/museum/ArtifactThumbnail";
import {
  unwrapRelation,
  type Artifact,
  type ExhibitionItem,
  type Story,
} from "@/types/database";

interface ExhibitionDetailClientProps {
  exhibitionId: string;
  initialItems: ExhibitionItem[];
}

export default function ExhibitionDetailClient({
  exhibitionId,
  initialItems,
}: ExhibitionDetailClientProps) {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<ExhibitionItem[]>(initialItems);
  const [isCurator, setIsCurator] = useState(false);

  const [allArtifacts, setAllArtifacts] = useState<
    Pick<Artifact, "id" | "title" | "artifact_type">[]
  >([]);
  const [allStories, setAllStories] = useState<
    Pick<Story, "id" | "title" | "story_type">[]
  >([]);

  const [targetKind, setTargetKind] = useState<"artifact" | "story">("artifact");
  const [selectedId, setSelectedId] = useState("");
  const [curatorNote, setCuratorNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadCuratorTools = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { curator: false, artifacts: [], stories: [] };

    const curator = await checkIsReviewer(supabase, user.id);
    if (!curator) return { curator: false, artifacts: [], stories: [] };

    const [{ data: artData }, { data: storyData }] = await Promise.all([
      supabase
        .from("artifacts")
        .select("id, title, artifact_type")
        .order("created_at", { ascending: false }),
      supabase
        .from("stories")
        .select("id, title, story_type")
        .order("created_at", { ascending: false }),
    ]);

    return {
      curator: true,
      artifacts:
        (artData as Pick<Artifact, "id" | "title" | "artifact_type">[] | null) ??
        [],
      stories:
        (storyData as Pick<Story, "id" | "title" | "story_type">[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    loadCuratorTools().then((res) => {
      if (cancelled) return;
      setIsCurator(res.curator);
      setAllArtifacts(res.artifacts);
      setAllStories(res.stories);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCuratorTools]);

  const reloadItems = async () => {
    const { data } = await supabase
      .from("exhibition_items")
      .select("*, artifacts(*), stories(*)")
      .eq("exhibition_id", exhibitionId)
      .order("position", { ascending: true });
    if (data) setItems(data as ExhibitionItem[]);
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setSaving(true);
    setFeedback(null);

    const { error } = await supabase.from("exhibition_items").insert({
      exhibition_id: exhibitionId,
      artifact_id: targetKind === "artifact" ? selectedId : null,
      story_id: targetKind === "story" ? selectedId : null,
      curator_note: curatorNote.trim() || null,
      position: items.length + 1,
    });

    setSaving(false);
    if (error) {
      setFeedback(`Could not add item: ${error.message}`);
    } else {
      setSelectedId("");
      setCuratorNote("");
      setFeedback("Item added to exhibition!");
      await reloadItems();
    }
  };

  const handleRemoveItem = async (id: string) => {
    const { error } = await supabase
      .from("exhibition_items")
      .delete()
      .eq("id", id);
    if (!error) {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }
  };

  return (
    <div className="space-y-8">
      {feedback && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {feedback}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center text-gray-500">
          No artifacts or stories have been curated into this gallery yet.
        </div>
      ) : (
        <div className="space-y-6">
          {items.map((item, idx) => {
            const artifact = unwrapRelation(item.artifacts);
            const story = unwrapRelation(item.stories);

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs"
              >
                <div className="bg-gray-900 text-white px-6 py-3 flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-amber-300">
                    Gallery Stop #{idx + 1} •{" "}
                    {artifact ? "Museum Artifact" : "Oral / Audio Story"}
                  </span>
                  {isCurator && (
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="text-red-300 hover:text-red-100"
                    >
                      Remove from Showcase
                    </button>
                  )}
                </div>

                <div className="p-6 space-y-4">
                  {item.curator_note && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-950 italic">
                      <span className="font-bold not-italic text-xs uppercase tracking-wider block text-amber-800 mb-1">
                        Curator Note
                      </span>
                      {item.curator_note}
                    </div>
                  )}

                  {artifact && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
                      <div className="md:col-span-1 rounded-xl overflow-hidden group">
                        <ArtifactThumbnail
                          artifact={artifact}
                          className="h-48 w-full"
                        />
                      </div>
                      <div className="md:col-span-2 space-y-2">
                        <h3 className="text-2xl font-bold text-gray-900">
                          {artifact.title}
                        </h3>
                        {artifact.era_label && (
                          <p className="text-xs font-semibold text-amber-700">
                            Era: {artifact.era_label}
                          </p>
                        )}
                        {artifact.description && (
                          <p className="text-sm text-gray-600 line-clamp-3">
                            {artifact.description}
                          </p>
                        )}
                        <Link
                          href={`/museum/${artifact.id}`}
                          className="inline-block text-sm font-semibold text-blue-700 hover:underline pt-1"
                        >
                          Inspect Full Artifact &rarr;
                        </Link>
                      </div>
                    </div>
                  )}

                  {story && (
                    <div className="space-y-3">
                      <h3 className="text-2xl font-bold text-gray-900">
                        {story.title}
                      </h3>
                      {story.speaker_name && (
                        <p className="text-xs font-semibold text-gray-600">
                          🎙 Spoken by {story.speaker_name}
                        </p>
                      )}
                      {story.audio_url && (
                        <div className="rounded-xl bg-gray-50 border border-gray-200 p-3">
                          <LanguageAudioPlayer src={story.audio_url} />
                        </div>
                      )}
                      <p className="text-sm text-gray-700 line-clamp-4 whitespace-pre-wrap">
                        {story.content}
                      </p>
                      <Link
                        href={`/stories/${story.id}`}
                        className="inline-block text-sm font-semibold text-blue-700 hover:underline"
                      >
                        Read Full Oral History &rarr;
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isCurator && (
        <form
          onSubmit={handleAddItem}
          className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4"
        >
          <h3 className="text-lg font-bold text-gray-900 border-b pb-2">
            Curator Controls: Add Archive Item to Exhibition
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-gray-600 mb-1">
                Item Source
              </label>
              <select
                value={targetKind}
                onChange={(e) => {
                  setTargetKind(e.target.value as "artifact" | "story");
                  setSelectedId("");
                }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
              >
                <option value="artifact">Museum Artifact / Photo / Video</option>
                <option value="story">Oral / Audio Story</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase text-gray-600 mb-1">
                Select Item
              </label>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
              >
                <option value="">Choose an item...</option>
                {targetKind === "artifact"
                  ? allArtifacts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.artifact_type || "photograph"})
                      </option>
                    ))
                  : allStories.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} ({s.story_type})
                      </option>
                    ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-gray-600 mb-1">
              Curator Note (Optional)
            </label>
            <textarea
              rows={2}
              value={curatorNote}
              onChange={(e) => setCuratorNote(e.target.value)}
              placeholder="Explain why this piece matters inside the exhibition..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !selectedId}
              className="rounded-lg bg-gray-900 px-5 py-2 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {saving ? "Adding..." : "Add to Exhibition"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
