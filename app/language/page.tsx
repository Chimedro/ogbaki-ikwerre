"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { unwrapRelation } from "@/types/database";
import {
  audioBufferToWavBlob,
  normalizeAudioForUpload,
} from "@/lib/audio/audioUtils";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";

interface LanguageEntryRow {
  id: string;
  word: string;
  meaning: string;
  category: string;
  pronunciation: string | null;
  dialect: string | null;
  example_sentence: string | null;
  example_translation: string | null;
  audio_url: string | null;
  contributor_id: string | null;
  created_at: string;
  profiles:
    | { display_name: string | null }
    | { display_name: string | null }[]
    | null;
}

const CATEGORIES = [
  { value: "word", label: "Vocabulary Word" },
  { value: "greeting", label: "Greeting & Courtesies" },
  { value: "proverb", label: "Proverb (Ilu)" },
  { value: "idiom", label: "Idiom & Expression" },
  { value: "song", label: "Chant / Folk Song Line" },
  { value: "lesson", label: "Grammar / Lesson Note" },
];

export default function LanguageHousePage() {
  const supabase = useMemo(() => createClient(), []);
  const [entries, setEntries] = useState<LanguageEntryRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dialectFilter, setDialectFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [existingAudioUrl, setExistingAudioUrl] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [word, setWord] = useState("");
  const [meaning, setMeaning] = useState("");
  const [category, setCategory] = useState("word");
  const [pronunciation, setPronunciation] = useState("");
  const [dialect, setDialect] = useState("");
  const [exampleSentence, setExampleSentence] = useState("");
  const [exampleTranslation, setExampleTranslation] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const fetchLanguageData = useCallback(async () => {
    const [authRes, entriesRes] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from("language_entries")
        .select(
          "id, word, meaning, category, pronunciation, dialect, example_sentence, example_translation, audio_url, contributor_id, created_at, profiles(display_name)"
        )
        .order("created_at", { ascending: false }),
    ]);

    return {
      userId: authRes.data.user?.id ?? null,
      entries: (entriesRes.data as LanguageEntryRow[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchLanguageData().then((data) => {
      if (cancelled) return;
      setCurrentUserId(data.userId);
      setEntries(data.entries);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLanguageData]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  const clearAudioSelection = () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioPreviewUrl(null);
    setAudioFile(null);
  };

  const handleFileChange = (file: File | null) => {
    clearAudioSelection();
    if (!file) return;
    setAudioFile(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
  };

  const startRecording = async () => {
    setFeedback(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setFeedback("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      clearAudioSelection();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordedChunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;

        const rawBlob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        let finalBlob: Blob = rawBlob;
        let finalName = "voice-recording.webm";

        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const ctx = new AudioCtx();
          const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
          finalBlob = audioBufferToWavBlob(decoded);
          finalName = "voice-recording.wav";
          await ctx.close();
        } catch {
          // Keep native MediaRecorder format if AudioContext decode is unavailable
        }

        const recordedFile = new File([finalBlob], finalName, {
          type: finalBlob.type,
        });
        setAudioFile(recordedFile);
        setAudioPreviewUrl(URL.createObjectURL(recordedFile));
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setFeedback(
        `Could not start microphone: ${
          err instanceof Error ? err.message : "Permission denied"
        }`
      );
    }
  };

  const stopRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
  };

  const reloadEntries = async () => {
    const data = await fetchLanguageData();
    setCurrentUserId(data.userId);
    setEntries(data.entries);
  };

  const resetEntryForm = () => {
    setEditingEntryId(null);
    setExistingAudioUrl(null);
    setWord("");
    setMeaning("");
    setCategory("word");
    setPronunciation("");
    setDialect("");
    setExampleSentence("");
    setExampleTranslation("");
    clearAudioSelection();
    setShowForm(false);
  };

  const startEditEntry = (entry: LanguageEntryRow) => {
    setFeedback(null);
    setConfirmDeleteId(null);
    setEditingEntryId(entry.id);
    setExistingAudioUrl(entry.audio_url);
    setWord(entry.word);
    setMeaning(entry.meaning);
    setCategory(entry.category || "word");
    setPronunciation(entry.pronunciation || "");
    setDialect(entry.dialect || "");
    setExampleSentence(entry.example_sentence || "");
    setExampleTranslation(entry.example_translation || "");
    clearAudioSelection();
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteEntry = async (id: string) => {
    setFeedback(null);
    const { error } = await supabase
      .from("language_entries")
      .delete()
      .eq("id", id);
    if (error) {
      setFeedback(`Error deleting entry: ${error.message}`);
      return;
    }
    setConfirmDeleteId(null);
    if (editingEntryId === id) resetEntryForm();
    setFeedback("Language entry deleted.");
    await reloadEntries();
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !word.trim() || !meaning.trim()) return;

    setSubmitting(true);
    setFeedback(null);

    let uploadedAudioUrl: string | null = editingEntryId
      ? existingAudioUrl
      : null;
    if (audioFile) {
      const normalized = await normalizeAudioForUpload(audioFile, audioFile.name);
      const filePath = `${currentUserId}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${normalized.ext}`;
      const { error: uploadError } = await supabase.storage
        .from("audio")
        .upload(filePath, normalized.blob, {
          contentType: normalized.contentType,
          upsert: false,
        });

      if (uploadError) {
        setFeedback(`Audio upload failed: ${uploadError.message}`);
        setSubmitting(false);
        return;
      }

      const { data: urlData } = supabase.storage
        .from("audio")
        .getPublicUrl(filePath);
      uploadedAudioUrl = urlData.publicUrl;
    }

    const payload = {
      word: word.trim(),
      meaning: meaning.trim(),
      category,
      pronunciation: pronunciation.trim() || null,
      dialect: dialect.trim() || null,
      example_sentence: exampleSentence.trim() || null,
      example_translation: exampleTranslation.trim() || null,
      audio_url: uploadedAudioUrl,
    };

    const { error } = editingEntryId
      ? await supabase
          .from("language_entries")
          .update(payload)
          .eq("id", editingEntryId)
      : await supabase.from("language_entries").insert({
          ...payload,
          contributor_id: currentUserId,
        });

    if (error) {
      setFeedback(`Error saving entry: ${error.message}`);
    } else {
      const wasEdit = Boolean(editingEntryId);
      resetEntryForm();
      setFeedback(
        wasEdit
          ? "Language entry updated."
          : "Entry added to the Iwhuruohna Language House."
      );
      await reloadEntries();
    }

    setSubmitting(false);
  };

  const uniqueDialects = Array.from(
    new Set(
      entries
        .map((entry) => entry.dialect?.trim())
        .filter((d): d is string => Boolean(d))
    )
  ).sort();

  const filteredEntries = entries.filter((entry) => {
    if (categoryFilter !== "all" && entry.category !== categoryFilter) {
      return false;
    }
    if (
      dialectFilter !== "all" &&
      (entry.dialect?.trim() || "") !== dialectFilter
    ) {
      return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      entry.word.toLowerCase().includes(q) ||
      entry.meaning.toLowerCase().includes(q) ||
      (entry.pronunciation ?? "").toLowerCase().includes(q) ||
      (entry.example_sentence ?? "").toLowerCase().includes(q) ||
      (entry.dialect ?? "").toLowerCase().includes(q)
    );
  });

  const audioCount = entries.filter((e) => Boolean(e.audio_url)).length;

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-green-700 mb-2">
              Linguistic Heritage & Oral Learning
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">
              Iwhuruohna Language House
            </h1>
            <p className="mt-2 text-gray-600 max-w-2xl">
              Learn and preserve Ikwerre vocabulary, greetings, proverbs,
              dialectal variations, example usage, and spoken pronunciation audio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/language/learn"
              className="inline-flex items-center justify-center rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-gray-950 hover:bg-amber-400 transition-colors"
            >
              🎓 Start Learning Academy &rarr;
            </Link>
            {currentUserId ? (
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="inline-flex items-center justify-center rounded-xl bg-green-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-800 transition-colors"
              >
                {showForm ? "Close Form" : "+ Teach a Word or Phrase"}
              </button>
            ) : (
              <Link
                href="/auth"
                className="inline-flex items-center justify-center rounded-xl border border-green-300 bg-white px-5 py-2.5 text-sm font-semibold text-green-800 hover:bg-green-50 transition-colors"
              >
                Sign in to Contribute
              </Link>
            )}
          </div>
        </div>

        {/* Gradual Learning Academy Banner */}
        <div className="mb-8 rounded-2xl bg-gradient-to-r from-green-900 to-emerald-800 text-white p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
              Guided 5-Level Study Path
            </span>
            <h2 className="text-lg sm:text-xl font-extrabold">
              Want to learn Ikwerre gradually step by step?
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100 max-w-2xl">
              Follow progressive lessons from foundational greetings and tone
              patterns to vocabulary flashcards, native audio listening, and
              multiple-choice quizzes with saved progress.
            </p>
          </div>
          <Link
            href="/language/learn"
            className="shrink-0 rounded-xl bg-white text-green-900 px-5 py-2.5 text-sm font-bold hover:bg-emerald-50 transition-colors text-center"
          >
            Enter Learning Academy &rarr;
          </Link>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-2xl font-extrabold text-gray-900">
              {entries.length}
            </div>
            <div className="text-xs text-gray-500">Total Entries</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-2xl font-extrabold text-green-700">
              {audioCount}
            </div>
            <div className="text-xs text-gray-500">With Spoken Audio</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-2xl font-extrabold text-amber-700">
              {entries.filter((e) => e.category === "proverb").length}
            </div>
            <div className="text-xs text-gray-500">Proverbs (Ilu)</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-2xl font-extrabold text-blue-700">
              {uniqueDialects.length}
            </div>
            <div className="text-xs text-gray-500">Recorded Dialects</div>
          </div>
        </div>

        {feedback && (
          <div className="mb-6 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
            {feedback}
          </div>
        )}

        {showForm && currentUserId && (
          <form
            onSubmit={handleSubmitEntry}
            className="mb-10 rounded-2xl border border-green-200 bg-white p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-900">
                {editingEntryId
                  ? "Edit Language Contribution"
                  : "Contribute to the Language House"}
              </h2>
              {editingEntryId && existingAudioUrl && !audioFile && (
                <button
                  type="button"
                  onClick={() => setExistingAudioUrl(null)}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Remove Existing Audio
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Ikwerre Word / Phrase *
                </label>
                <input
                  type="text"
                  required
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  placeholder="e.g., Ndewo / Iwhuruohna"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  English Meaning / Translation *
                </label>
                <input
                  type="text"
                  required
                  value={meaning}
                  onChange={(e) => setMeaning(e.target.value)}
                  placeholder="e.g., Welcome / Well done"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white focus:border-green-600 focus:outline-none"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Dialect / Community Variant
                </label>
                <input
                  type="text"
                  value={dialect}
                  onChange={(e) => setDialect(e.target.value)}
                  placeholder="e.g., Ogbaki, Emohua, Aluu, Elele"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Phonetic Pronunciation Guide
                </label>
                <input
                  type="text"
                  value={pronunciation}
                  onChange={(e) => setPronunciation(e.target.value)}
                  placeholder="e.g., n-deh-woh"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Pronunciation Audio (Record or Upload)
                </label>
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {!isRecording ? (
                      <button
                        type="button"
                        onClick={startRecording}
                        className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        Record Voice
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopRecording}
                        className="rounded-lg bg-gray-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-gray-800 animate-pulse"
                      >
                        Stop Recording ({recordingSeconds}s)
                      </button>
                    )}
                    <label className="cursor-pointer rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                      Choose Audio File
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={(e) =>
                          handleFileChange(e.target.files?.[0] ?? null)
                        }
                        className="hidden"
                      />
                    </label>
                    {audioFile && (
                      <button
                        type="button"
                        onClick={clearAudioSelection}
                        className="text-xs font-medium text-gray-500 hover:text-red-600"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {audioPreviewUrl && (
                    <div className="rounded-lg border border-green-200 bg-green-50/50 p-2">
                      <p className="text-[11px] text-green-800 font-medium mb-1">
                        Ready: {audioFile?.name}
                      </p>
                      <LanguageAudioPlayer src={audioPreviewUrl} />
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Example Sentence in Ikwerre
                </label>
                <input
                  type="text"
                  value={exampleSentence}
                  onChange={(e) => setExampleSentence(e.target.value)}
                  placeholder="Example usage in a full sentence..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Example English Translation
                </label>
                <input
                  type="text"
                  value={exampleTranslation}
                  onChange={(e) => setExampleTranslation(e.target.value)}
                  placeholder="English translation of the example sentence..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={resetEntryForm}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
              >
                {submitting
                  ? "Saving..."
                  : editingEntryId
                    ? "Save Changes"
                    : "Save Entry"}
              </button>
            </div>
          </form>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row gap-3 mb-8 bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search word, meaning, pronunciation, or example..."
            className="flex-1 rounded-xl border border-gray-300 px-3.5 py-2 text-sm focus:border-green-600 focus:outline-none"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white focus:border-green-600 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
          <select
            value={dialectFilter}
            onChange={(e) => setDialectFilter(e.target.value)}
            className="rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white focus:border-green-600 focus:outline-none"
          >
            <option value="all">All Dialects</option>
            {uniqueDialects.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-500">
            Loading language entries...
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <p className="text-gray-700 font-semibold mb-1">
              No language entries found.
            </p>
            <p className="text-sm text-gray-500">
              Adjust your search filters or contribute a new Ikwerre word or proverb.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredEntries.map((entry) => {
              const contributor = unwrapRelation(entry.profiles);
              return (
                <div
                  key={entry.id}
                  className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="inline-flex items-center rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-green-800">
                        {entry.category}
                      </span>
                      {entry.dialect && (
                        <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          {entry.dialect} Dialect
                        </span>
                      )}
                    </div>

                    <h3 className="text-xl font-bold text-gray-900">
                      {entry.word}
                    </h3>
                    {entry.pronunciation && (
                      <p className="text-xs font-mono text-gray-500 mt-0.5">
                        /{entry.pronunciation}/
                      </p>
                    )}

                    <p className="mt-2 text-gray-700 font-medium">
                      {entry.meaning}
                    </p>

                    {(entry.example_sentence || entry.example_translation) && (
                      <div className="mt-4 rounded-xl bg-gray-50 border border-gray-100 p-3 text-sm">
                        {entry.example_sentence && (
                          <p className="text-gray-900 italic">
                            &ldquo;{entry.example_sentence}&rdquo;
                          </p>
                        )}
                        {entry.example_translation && (
                          <p className="text-gray-600 text-xs mt-1">
                            {entry.example_translation}
                          </p>
                        )}
                      </div>
                    )}

                    {entry.audio_url && (
                      <div className="mt-4">
                        <LanguageAudioPlayer src={entry.audio_url} />
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
                    <span>
                      Shared by {contributor?.display_name || "Community Member"}{" "}
                      &bull; {new Date(entry.created_at).toLocaleDateString()}
                    </span>

                    {currentUserId &&
                      entry.contributor_id === currentUserId && (
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => startEditEntry(entry)}
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            Edit
                          </button>
                          {confirmDeleteId === entry.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteEntry(entry.id)}
                                className="font-bold text-red-600 hover:underline"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-gray-500 hover:text-gray-700"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              className="text-gray-400 hover:text-red-600"
                            >
                              Delete
                            </button>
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
