"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { normalizeAudioForUpload } from "@/lib/audio/audioUtils";
import AudioRecorderField from "@/components/audio/AudioRecorderField";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";
import {
  unwrapRelation,
  type LineageNode,
  type Story,
} from "@/types/database";

type NodeOption = Pick<LineageNode, "id" | "name">;

export default function StoriesPage() {
  const supabase = useMemo(() => createClient(), []);
  const [stories, setStories] = useState<Story[]>([]);
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Filter State
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [audioOnly, setAudioOnly] = useState(false);

  // Form State
  const [title, setTitle] = useState("");
  const [storyType, setStoryType] = useState("oral_history");
  const [speakerName, setSpeakerName] = useState("");
  const [languageSpoken, setLanguageSpoken] = useState("Ikwerre");
  const [recordedYear, setRecordedYear] = useState("");
  const [content, setContent] = useState("");
  const [translation, setTranslation] = useState("");
  const [nodeId, setNodeId] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);

  const fetchStoriesData = useCallback(async () => {
    const [{ data: storyData }, { data: nodeData }] = await Promise.all([
      supabase
        .from("stories")
        .select("*, profiles(display_name), lineage_nodes(name, slug)")
        .order("created_at", { ascending: false }),
      supabase.from("lineage_nodes").select("id, name").order("name"),
    ]);

    return {
      stories: (storyData as Story[] | null) ?? null,
      nodes: (nodeData as NodeOption[] | null) ?? null,
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchStoriesData().then((data) => {
      if (cancelled) return;
      if (data.stories) setStories(data.stories);
      if (data.nodes) setNodes(data.nodes);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchStoriesData]);

  const filteredStories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stories.filter((story) => {
      if (typeFilter && story.story_type !== typeFilter) return false;
      if (audioOnly && !story.audio_url) return false;
      if (!q) return true;
      const node = unwrapRelation(story.lineage_nodes);
      return (
        story.title.toLowerCase().includes(q) ||
        story.content.toLowerCase().includes(q) ||
        (story.speaker_name || "").toLowerCase().includes(q) ||
        (node?.name || "").toLowerCase().includes(q)
      );
    });
  }, [stories, search, typeFilter, audioOnly]);

  const handleSubmitStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() && !audioFile) {
      setMessage("Error: Provide either a written story/transcript or an audio recording.");
      return;
    }

    setLoading(true);
    setMessage("");

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setMessage("Error: You must be logged in to contribute.");
      setLoading(false);
      return;
    }

    let uploadedAudioUrl: string | null = null;
    if (audioFile) {
      const normalized = await normalizeAudioForUpload(audioFile, audioFile.name);
      const filePath = `${user.id}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${normalized.ext}`;

      const { error: uploadError } = await supabase.storage
        .from("audio")
        .upload(filePath, normalized.blob, {
          contentType: normalized.contentType,
          upsert: false,
        });

      if (uploadError) {
        setMessage("Error uploading audio: " + uploadError.message);
        setLoading(false);
        return;
      }

      uploadedAudioUrl = supabase.storage
        .from("audio")
        .getPublicUrl(filePath).data.publicUrl;
    }

    const { error } = await supabase.from("stories").insert({
      title: title.trim(),
      story_type: storyType,
      speaker_name: speakerName.trim() || null,
      language_spoken: languageSpoken.trim() || null,
      recorded_year: recordedYear.trim() || null,
      content: content.trim() || "(Audio oral history recording — transcript pending)",
      translation: translation.trim() || null,
      audio_url: uploadedAudioUrl,
      lineage_node_id: nodeId || null,
      contributor_id: user.id,
    });

    setLoading(false);
    if (error) {
      setMessage("Error: " + error.message);
    } else {
      setMessage("Story & oral recording preserved in the Living Museum!");
      setTitle("");
      setSpeakerName("");
      setRecordedYear("");
      setContent("");
      setTranslation("");
      setNodeId("");
      setAudioFile(null);
      const data = await fetchStoriesData();
      if (data.stories) setStories(data.stories);
    }
  };

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-12">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700 mb-2">
            Voices of the Elders &amp; Family Memory
          </p>
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            Oral History &amp; Audio Stories
          </h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            Preserve elders&apos; voices in Ikwerre or English, alongside written
            transcripts, translations, and lineage connections.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
          {/* Left Column: Contribution Form */}
          <div className="lg:col-span-1">
            <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs sticky top-24">
              <h2 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">
                Preserve a Story
              </h2>

              {message && (
                <div
                  className={`p-3 mb-4 rounded-md text-sm font-medium ${
                    message.includes("Error")
                      ? "bg-red-50 text-red-800"
                      : "bg-green-50 text-green-800"
                  }`}
                >
                  {message}
                </div>
              )}

              <form onSubmit={handleSubmitStory} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Story / Recording Title *
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., How Our Fathers Settled Eliozu"
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Type
                    </label>
                    <select
                      value={storyType}
                      onChange={(e) => setStoryType(e.target.value)}
                      className="w-full px-2.5 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                    >
                      <option value="oral_history">
                        Oral History / Elder Voice
                      </option>
                      <option value="family_story">Family Story</option>
                      <option value="historical_event">Historical Event</option>
                      <option value="legend">Traditional Legend</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Community Link
                    </label>
                    <select
                      value={nodeId}
                      onChange={(e) => setNodeId(e.target.value)}
                      className="w-full px-2.5 py-2 mt-1 border rounded-lg text-black text-sm bg-white"
                    >
                      <option value="">General / All</option>
                      {nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-gray-700">
                      Speaker / Elder Name
                    </label>
                    <input
                      type="text"
                      value={speakerName}
                      onChange={(e) => setSpeakerName(e.target.value)}
                      placeholder="e.g., Elder Worlu"
                      className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700">
                      Year
                    </label>
                    <input
                      type="text"
                      value={recordedYear}
                      onChange={(e) => setRecordedYear(e.target.value)}
                      placeholder="e.g., 2026"
                      className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700">
                    Language Spoken
                  </label>
                  <input
                    type="text"
                    value={languageSpoken}
                    onChange={(e) => setLanguageSpoken(e.target.value)}
                    placeholder="Ikwerre, English, Pidgin..."
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                  />
                </div>

                <AudioRecorderField
                  file={audioFile}
                  onFileChange={setAudioFile}
                />

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Story / Transcript
                  </label>
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    rows={4}
                    placeholder="Write the story or oral transcript..."
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700">
                    English Translation (If spoken in Ikwerre)
                  </label>
                  <textarea
                    value={translation}
                    onChange={(e) => setTranslation(e.target.value)}
                    rows={2}
                    placeholder="Optional English translation..."
                    className="w-full px-3 py-2 mt-1 border rounded-lg text-black text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
                >
                  {loading ? "Archiving..." : "Preserve Story"}
                </button>
              </form>
            </div>
          </div>

          {/* Right Column: The Stories */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search stories, elders, communities..."
                  className="flex-1 px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-black"
                />
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-xl text-sm text-black bg-white"
                >
                  <option value="">All Story Types</option>
                  <option value="oral_history">Oral History</option>
                  <option value="family_story">Family Story</option>
                  <option value="historical_event">Historical Event</option>
                  <option value="legend">Traditional Legend</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-600">
                <input
                  type="checkbox"
                  checked={audioOnly}
                  onChange={(e) => setAudioOnly(e.target.checked)}
                  className="rounded border-gray-300"
                />
                Show Audio Stories Only
              </label>
            </div>

            {filteredStories.length === 0 ? (
              <div className="bg-white p-12 text-center rounded-2xl border border-gray-200">
                <p className="text-gray-500">
                  {stories.length === 0
                    ? "No stories have been recorded yet. Be the first to preserve a memory."
                    : "No stories match your filter."}
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {filteredStories.map((story) => {
                  const node = unwrapRelation(story.lineage_nodes);
                  const author = unwrapRelation(story.profiles);
                  return (
                    <div
                      key={story.id}
                      className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs hover:shadow-md transition-shadow space-y-4"
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div>
                          <Link
                            href={`/stories/${story.id}`}
                            className="text-2xl font-bold text-gray-900 hover:text-blue-700 hover:underline"
                          >
                            {story.title}
                          </Link>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 mt-1.5">
                            {story.speaker_name && (
                              <span className="font-semibold text-gray-700">
                                🎙 Speaker: {story.speaker_name}
                              </span>
                            )}
                            {story.language_spoken && (
                              <span>• {story.language_spoken}</span>
                            )}
                            {story.recorded_year && (
                              <span>• Recorded {story.recorded_year}</span>
                            )}
                            {node?.name && node?.slug && (
                              <Link
                                href={`/explore/${node.slug}`}
                                className="text-blue-600 font-medium hover:underline"
                              >
                                • 📍 {node.name}
                              </Link>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className="px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-xs font-semibold uppercase tracking-wider">
                            {story.story_type.replace(/_/g, " ")}
                          </span>
                          {story.audio_url && (
                            <span className="px-2.5 py-0.5 bg-green-100 text-green-800 rounded-full text-[10px] font-bold uppercase">
                              Audio Recorded
                            </span>
                          )}
                        </div>
                      </div>

                      {story.audio_url && (
                        <div className="rounded-xl bg-amber-50/50 border border-amber-200 p-3">
                          <LanguageAudioPlayer src={story.audio_url} />
                        </div>
                      )}

                      <div className="text-sm text-gray-700 whitespace-pre-wrap line-clamp-5 leading-relaxed">
                        {story.content}
                      </div>

                      <div className="pt-4 border-t border-gray-100 flex justify-between items-center text-xs text-gray-400">
                        <span>
                          Preserved by{" "}
                          {author?.display_name || "Community Member"}
                        </span>
                        <div className="flex items-center gap-4">
                          <span>
                            {new Date(story.created_at).toLocaleDateString()}
                          </span>
                          <Link
                            href={`/stories/${story.id}`}
                            className="text-blue-600 font-semibold hover:underline"
                          >
                            Open Story &rarr;
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
