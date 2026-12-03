"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  unwrapRelation,
  type LanguageEntry,
  type LanguageLesson,
  type LanguageProgress,
} from "@/types/database";
import { CURRICULUM_LEVELS, getLevelForCategory } from "@/lib/language/levels";
import {
  audioBufferToWavBlob,
  normalizeAudioForUpload,
} from "@/lib/audio/audioUtils";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";

const LOCAL_PROGRESS_KEY = "ogbaki_lang_local_progress_v1";

type StudyMode = "lessons" | "flashcards" | "quiz";

interface QuizQuestion {
  entry: LanguageEntry;
  options: string[];
  correctMeaning: string;
}

function makeProgressKey(itemType: "entry" | "lesson", itemId: string) {
  return `${itemType}:${itemId}`;
}

function buildQuizDeck(
  levelEntries: LanguageEntry[],
  allEntries: LanguageEntry[]
): QuizQuestion[] {
  const source = levelEntries.length > 0 ? levelEntries : allEntries;
  if (allEntries.length < 2 || source.length === 0) return [];

  const shuffledSource = [...source].sort(() => Math.random() - 0.5).slice(0, 8);
  return shuffledSource.map((entry) => {
    const distractors = allEntries
      .filter((candidate) => candidate.id !== entry.id && candidate.meaning !== entry.meaning)
      .map((candidate) => candidate.meaning);
    const uniqueDistractors = Array.from(new Set(distractors))
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    const options = [entry.meaning, ...uniqueDistractors].sort(
      () => Math.random() - 0.5
    );
    return {
      entry,
      options,
      correctMeaning: entry.meaning,
    };
  });
}

export default function IkwerreLearningAcademyPage() {
  const supabase = useMemo(() => createClient(), []);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [entries, setEntries] = useState<LanguageEntry[]>([]);
  const [lessons, setLessons] = useState<LanguageLesson[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [v8Ready, setV8Ready] = useState(true);

  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [studyMode, setStudyMode] = useState<StudyMode>("lessons");

  // Flashcards state
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [unmasteredOnly, setUnmasteredOnly] = useState(false);

  // Quiz state
  const [quizDeck, setQuizDeck] = useState<QuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  // Teacher / elder lesson authoring state
  const [showLessonForm, setShowLessonForm] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [existingAudioUrl, setExistingAudioUrl] = useState<string | null>(null);
  const [confirmDeleteLessonId, setConfirmDeleteLessonId] = useState<
    string | null
  >(null);
  const [lessonLevel, setLessonLevel] = useState(1);
  const [lessonOrder, setLessonOrder] = useState(1);
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSummary, setLessonSummary] = useState("");
  const [lessonBody, setLessonBody] = useState("");
  const [dialectNotes, setDialectNotes] = useState("");
  const [practicePrompt, setPracticePrompt] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const fetchAcademyData = useCallback(async () => {
    const [authRes, entriesRes, lessonsRes] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from("language_entries")
        .select(
          "id, word, meaning, category, pronunciation, dialect, example_sentence, example_translation, audio_url, contributor_id, created_at, profiles(display_name)"
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("language_lessons")
        .select(
          "id, level_number, lesson_order, title, summary, lesson_body, dialect_notes, practice_prompt, audio_url, author_id, status, created_at, profiles(display_name)"
        )
        .order("level_number", { ascending: true })
        .order("lesson_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

    const userId = authRes.data.user?.id ?? null;
    const nextMap: Record<string, number> = {};
    let hasV8Tables = !lessonsRes.error;

    if (userId) {
      const progressRes = await supabase
        .from("language_progress")
        .select("id, profile_id, item_type, item_id, mastery_level, updated_at")
        .eq("profile_id", userId);

      if (progressRes.error) {
        hasV8Tables = false;
      } else {
        for (const row of (progressRes.data as LanguageProgress[] | null) ?? []) {
          nextMap[makeProgressKey(row.item_type, row.item_id)] =
            row.mastery_level;
        }
      }
    }

    if (!userId || !hasV8Tables) {
      try {
        const raw = window.localStorage.getItem(LOCAL_PROGRESS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, number>;
          Object.assign(nextMap, parsed);
        }
      } catch {
        // Ignore unavailable localStorage
      }
    }

    return {
      userId,
      entries: (entriesRes.data as LanguageEntry[] | null) ?? [],
      lessons: (lessonsRes.data as LanguageLesson[] | null) ?? [],
      progressMap: nextMap,
      hasV8Tables,
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchAcademyData().then((res) => {
      if (cancelled) return;
      setCurrentUserId(res.userId);
      setEntries(res.entries);
      setLessons(res.lessons);
      setProgressMap(res.progressMap);
      setV8Ready(res.hasV8Tables);
      const level1Entries = res.entries.filter(
        (e) => getLevelForCategory(e.category) === 1
      );
      setQuizDeck(buildQuizDeck(level1Entries, res.entries));
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchAcademyData]);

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

  const handleAudioFileChange = (file: File | null) => {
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
        let finalName = "lesson-voice.webm";
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const ctx = new AudioCtx();
          const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
          finalBlob = audioBufferToWavBlob(decoded);
          finalName = "lesson-voice.wav";
          await ctx.close();
        } catch {
          // Keep native format if decode fails
        }

        const file = new File([finalBlob], finalName, { type: finalBlob.type });
        setAudioFile(file);
        setAudioPreviewUrl(URL.createObjectURL(file));
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setFeedback(
        `Microphone error: ${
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

  const persistProgress = async (
    itemType: "entry" | "lesson",
    itemId: string,
    masteryLevel: number // 0 removes completion, 1 = practiced, 2 = mastered
  ) => {
    const key = makeProgressKey(itemType, itemId);
    const updated = { ...progressMap };
    if (masteryLevel <= 0) {
      delete updated[key];
    } else {
      updated[key] = masteryLevel;
    }
    setProgressMap(updated);

    try {
      window.localStorage.setItem(LOCAL_PROGRESS_KEY, JSON.stringify(updated));
    } catch {
      // Ignore localStorage failure
    }

    if (!currentUserId || !v8Ready) return;

    if (masteryLevel <= 0) {
      await supabase
        .from("language_progress")
        .delete()
        .eq("profile_id", currentUserId)
        .eq("item_type", itemType)
        .eq("item_id", itemId);
    } else {
      await supabase.from("language_progress").upsert(
        {
          profile_id: currentUserId,
          item_type: itemType,
          item_id: itemId,
          mastery_level: masteryLevel,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "profile_id,item_type,item_id" }
      );
    }
  };

  const activeLevelMeta =
    CURRICULUM_LEVELS.find((l) => l.level === selectedLevel) ??
    CURRICULUM_LEVELS[0];

  const activeLevelEntries = useMemo(
    () =>
      entries.filter(
        (entry) => getLevelForCategory(entry.category) === selectedLevel
      ),
    [entries, selectedLevel]
  );

  const activeLevelLessons = useMemo(
    () => lessons.filter((lesson) => lesson.level_number === selectedLevel),
    [lessons, selectedLevel]
  );

  const flashcardPool = useMemo(() => {
    if (!unmasteredOnly) return activeLevelEntries;
    return activeLevelEntries.filter(
      (entry) => (progressMap[makeProgressKey("entry", entry.id)] ?? 0) < 2
    );
  }, [activeLevelEntries, progressMap, unmasteredOnly]);

  const safeCardIndex =
    flashcardPool.length > 0 ? Math.min(cardIndex, flashcardPool.length - 1) : 0;
  const activeCard = flashcardPool[safeCardIndex] ?? null;

  const handleSelectLevel = (levelNum: number) => {
    setSelectedLevel(levelNum);
    setCardIndex(0);
    setCardFlipped(false);
    const nextLevelEntries = entries.filter(
      (e) => getLevelForCategory(e.category) === levelNum
    );
    setQuizDeck(buildQuizDeck(nextLevelEntries, entries));
    setQuizIndex(0);
    setSelectedOption(null);
    setQuizScore(0);
    setQuizFinished(false);
  };

  const handleRestartQuiz = () => {
    setQuizDeck(buildQuizDeck(activeLevelEntries, entries));
    setQuizIndex(0);
    setSelectedOption(null);
    setQuizScore(0);
    setQuizFinished(false);
  };

  const handleQuizAnswer = (option: string) => {
    if (selectedOption !== null) return;
    const currentQ = quizDeck[quizIndex];
    if (!currentQ) return;

    setSelectedOption(option);
    if (option === currentQ.correctMeaning) {
      setQuizScore((s) => s + 1);
      const existing =
        progressMap[makeProgressKey("entry", currentQ.entry.id)] ?? 0;
      if (existing < 2) {
        void persistProgress("entry", currentQ.entry.id, 2);
      }
    }
  };

  const handleNextQuizQuestion = () => {
    if (quizIndex + 1 >= quizDeck.length) {
      setQuizFinished(true);
    } else {
      setQuizIndex((i) => i + 1);
      setSelectedOption(null);
    }
  };

  const resetLessonForm = () => {
    setEditingLessonId(null);
    setExistingAudioUrl(null);
    setLessonTitle("");
    setLessonSummary("");
    setLessonBody("");
    setDialectNotes("");
    setPracticePrompt("");
    clearAudioSelection();
    setShowLessonForm(false);
  };

  const startEditLesson = (lesson: LanguageLesson) => {
    setFeedback(null);
    setConfirmDeleteLessonId(null);
    setEditingLessonId(lesson.id);
    setExistingAudioUrl(lesson.audio_url);
    setLessonLevel(lesson.level_number);
    setLessonOrder(lesson.lesson_order);
    setLessonTitle(lesson.title);
    setLessonSummary(lesson.summary || "");
    setLessonBody(lesson.lesson_body);
    setDialectNotes(lesson.dialect_notes || "");
    setPracticePrompt(lesson.practice_prompt || "");
    clearAudioSelection();
    setShowLessonForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteLesson = async (lessonId: string) => {
    setFeedback(null);
    const { error } = await supabase
      .from("language_lessons")
      .delete()
      .eq("id", lessonId);
    if (error) {
      setFeedback(`Could not delete lesson: ${error.message}`);
      return;
    }
    setConfirmDeleteLessonId(null);
    if (editingLessonId === lessonId) resetLessonForm();
    setFeedback("Lesson deleted.");
    const refreshed = await fetchAcademyData();
    setLessons(refreshed.lessons);
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !lessonTitle.trim() || !lessonBody.trim()) return;

    setSubmitting(true);
    setFeedback(null);

    let uploadedAudioUrl: string | null = editingLessonId
      ? existingAudioUrl
      : null;
    if (audioFile) {
      const normalized = await normalizeAudioForUpload(audioFile, audioFile.name);
      const filePath = `${currentUserId}/lesson-${Date.now()}-${Math.random()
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

    const lessonPayload = {
      level_number: lessonLevel,
      lesson_order: Math.max(1, lessonOrder),
      title: lessonTitle.trim(),
      summary: lessonSummary.trim() || null,
      lesson_body: lessonBody.trim(),
      dialect_notes: dialectNotes.trim() || null,
      practice_prompt: practicePrompt.trim() || null,
      audio_url: uploadedAudioUrl,
      status: "published",
    };

    const { error } = editingLessonId
      ? await supabase
          .from("language_lessons")
          .update(lessonPayload)
          .eq("id", editingLessonId)
      : await supabase.from("language_lessons").insert({
          ...lessonPayload,
          author_id: currentUserId,
        });

    if (error) {
      setFeedback(`Could not save lesson: ${error.message}`);
    } else {
      const wasEdit = Boolean(editingLessonId);
      resetLessonForm();
      setFeedback(
        wasEdit
          ? "Guided lesson updated."
          : "Guided lesson added to the Ikwerre Learning Academy."
      );
      const refreshed = await fetchAcademyData();
      setLessons(refreshed.lessons);
      setSelectedLevel(lessonLevel);
      setStudyMode("lessons");
    }

    setSubmitting(false);
  };

  // Overall progress metrics
  const totalTrackableItems = entries.length + lessons.length;
  const completedEntriesCount = entries.filter(
    (e) => (progressMap[makeProgressKey("entry", e.id)] ?? 0) >= 2
  ).length;
  const completedLessonsCount = lessons.filter(
    (l) => (progressMap[makeProgressKey("lesson", l.id)] ?? 0) >= 1
  ).length;
  const totalCompleted = completedEntriesCount + completedLessonsCount;
  const overallPct =
    totalTrackableItems > 0
      ? Math.round((totalCompleted / totalTrackableItems) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-green-700 mb-1.5">
              Iwhuruohna Language House &bull; Step-by-Step Study
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">
              Ikwerre Learning Academy
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-gray-600 max-w-2xl">
              Learn Ikwerre gradually from foundational greetings and tone
              patterns to everyday vocabulary, proverbs, songs, and cultural
              fluency.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/language"
              className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              &larr; Phrasebook &amp; Archive
            </Link>
            {currentUserId ? (
              <button
                type="button"
                onClick={() => {
                  setLessonLevel(selectedLevel);
                  setShowLessonForm((v) => !v);
                }}
                className="rounded-xl bg-green-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-green-800 transition-colors"
              >
                {showLessonForm ? "Close Lesson Form" : "+ Author Guided Lesson"}
              </button>
            ) : (
              <Link
                href="/auth"
                className="rounded-xl bg-gray-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-gray-800"
              >
                Sign In to Save Progress
              </Link>
            )}
          </div>
        </div>

        {/* Learner Progress Banner */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Your Learning Journey
              </p>
              <p className="text-sm font-bold text-gray-900 mt-0.5">
                {completedLessonsCount} of {lessons.length} lessons completed
                &bull; {completedEntriesCount} of {entries.length} words &amp;
                phrases mastered
              </p>
            </div>
            <span className="text-sm font-extrabold text-green-700 bg-green-50 border border-green-200 px-3 py-1 rounded-full">
              {overallPct}% Overall
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
            <div
              className="h-full bg-green-600 rounded-full transition-all duration-300"
              style={{ width: `${overallPct}%` }}
            />
          </div>
          {!currentUserId && (
            <p className="text-xs text-gray-500 mt-2">
              Practicing in guest mode (saved in this browser).{" "}
              <Link href="/auth" className="text-blue-700 font-semibold underline">
                Sign in
              </Link>{" "}
              to sync progress across devices.
            </p>
          )}
        </div>

        {!v8Ready && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
            Note: Guided lessons &amp; database progress sync will activate once{" "}
            <code>supabase/v8_language_academy.sql</code> is run in Supabase.
            Flashcards and quizzes from community entries already work below!
          </div>
        )}

        {feedback && (
          <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-900 font-medium">
            {feedback}
          </div>
        )}

        {/* Teacher / Elder Guided Lesson Form */}
        {showLessonForm && currentUserId && (
          <form
            onSubmit={handleCreateLesson}
            className="bg-white rounded-2xl border border-green-200 p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-900">
                {editingLessonId
                  ? "Edit Guided Language Lesson"
                  : "Add a Guided Language Lesson"}
              </h2>
              {editingLessonId && existingAudioUrl && !audioFile && (
                <button
                  type="button"
                  onClick={() => setExistingAudioUrl(null)}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Remove Existing Audio
                </button>
              )}
            </div>
            <p className="text-xs text-gray-600">
              Help learners progress gradually with clear explanations, dialect
              notes, spoken pronunciation audio, and practice tasks.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Curriculum Level
                </label>
                <select
                  value={lessonLevel}
                  onChange={(e) => setLessonLevel(Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black bg-white"
                >
                  {CURRICULUM_LEVELS.map((lvl) => (
                    <option key={lvl.level} value={lvl.level}>
                      {lvl.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Step Order in Level
                </label>
                <input
                  type="number"
                  min={1}
                  value={lessonOrder}
                  onChange={(e) => setLessonOrder(Number(e.target.value) || 1)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Lesson Title *
                </label>
                <input
                  type="text"
                  required
                  value={lessonTitle}
                  onChange={(e) => setLessonTitle(e.target.value)}
                  placeholder="e.g. Morning & Evening Greetings"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Short Summary
              </label>
              <input
                type="text"
                value={lessonSummary}
                onChange={(e) => setLessonSummary(e.target.value)}
                placeholder="One-line goal of this lesson"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Lesson Explanation &amp; Examples *
              </label>
              <textarea
                required
                rows={4}
                value={lessonBody}
                onChange={(e) => setLessonBody(e.target.value)}
                placeholder="Explain how the words or phrases work, tone tips, and usage context..."
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Dialect &amp; Community Notes
                </label>
                <textarea
                  rows={2}
                  value={dialectNotes}
                  onChange={(e) => setDialectNotes(e.target.value)}
                  placeholder="Optional differences across Obio, Akpor, Evo, etc."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Practice Exercise Prompt
                </label>
                <textarea
                  rows={2}
                  value={practicePrompt}
                  onChange={(e) => setPracticePrompt(e.target.value)}
                  placeholder="e.g. Greet an elder in your family group chat today..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-black"
                />
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-gray-800">
                Optional Spoken Lesson Audio
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    🎙 Record Voice Explanation
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white animate-pulse"
                  >
                    Stop Recording ({recordingSeconds}s)
                  </button>
                )}

                <label className="cursor-pointer rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100">
                  Upload Audio File
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={(e) =>
                      handleAudioFileChange(e.target.files?.[0] ?? null)
                    }
                    className="hidden"
                  />
                </label>

                {audioFile && (
                  <button
                    type="button"
                    onClick={clearAudioSelection}
                    className="text-xs text-red-600 font-semibold hover:underline"
                  >
                    Remove Audio
                  </button>
                )}
              </div>
              {audioPreviewUrl && (
                <audio controls src={audioPreviewUrl} className="w-full h-9" />
              )}
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={resetLessonForm}
                className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-green-700 px-6 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50"
              >
                {submitting
                  ? "Saving..."
                  : editingLessonId
                    ? "Save Lesson Changes"
                    : "Publish Lesson"}
              </button>
            </div>
          </form>
        )}

        {/* 5-Level Progressive Pathway Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {CURRICULUM_LEVELS.map((lvl) => {
            const lvlEntries = entries.filter(
              (e) => getLevelForCategory(e.category) === lvl.level
            );
            const lvlLessons = lessons.filter(
              (l) => l.level_number === lvl.level
            );
            const totalItems = lvlEntries.length + lvlLessons.length;
            const doneEntries = lvlEntries.filter(
              (e) => (progressMap[makeProgressKey("entry", e.id)] ?? 0) >= 2
            ).length;
            const doneLessons = lvlLessons.filter(
              (l) => (progressMap[makeProgressKey("lesson", l.id)] ?? 0) >= 1
            ).length;
            const pct =
              totalItems > 0
                ? Math.round(((doneEntries + doneLessons) / totalItems) * 100)
                : 0;
            const selected = selectedLevel === lvl.level;

            return (
              <button
                key={lvl.level}
                type="button"
                onClick={() => handleSelectLevel(lvl.level)}
                className={`text-left rounded-2xl border p-4 transition-all ${
                  selected
                    ? `${lvl.accentClass} ring-2 ring-offset-1 ring-gray-900 shadow-sm`
                    : "bg-white border-gray-200 hover:border-gray-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${lvl.badgeClass}`}
                  >
                    Level {lvl.level}
                  </span>
                  <span className="text-xs font-bold text-gray-700">{pct}%</span>
                </div>
                <p className="text-sm font-bold text-gray-900 leading-snug">
                  {lvl.shortTitle}
                </p>
                <p className="text-[11px] text-gray-500 mt-1">
                  {lvlLessons.length} lesson{lvlLessons.length === 1 ? "" : "s"}{" "}
                  &bull; {lvlEntries.length} card
                  {lvlEntries.length === 1 ? "" : "s"}
                </p>
              </button>
            );
          })}
        </div>

        {/* Active Level Workspace */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-gray-900">
                {activeLevelMeta.title}
              </h2>
              <p className="text-sm text-gray-600 mt-0.5">
                {activeLevelMeta.description}
              </p>
            </div>

            <div className="inline-flex bg-gray-100 p-1 rounded-xl text-xs font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setStudyMode("lessons")}
                className={`px-3.5 py-2 rounded-lg transition-colors ${
                  studyMode === "lessons"
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Lessons ({activeLevelLessons.length})
              </button>
              <button
                type="button"
                onClick={() => setStudyMode("flashcards")}
                className={`px-3.5 py-2 rounded-lg transition-colors ${
                  studyMode === "flashcards"
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Flashcards ({activeLevelEntries.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudyMode("quiz");
                  if (quizDeck.length === 0) handleRestartQuiz();
                }}
                className={`px-3.5 py-2 rounded-lg transition-colors ${
                  studyMode === "quiz"
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Practice Quiz
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {loading ? (
              <div className="py-12 text-center text-sm text-gray-500">
                Loading Ikwerre Learning Academy...
              </div>
            ) : studyMode === "lessons" ? (
              activeLevelLessons.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm text-gray-600">
                    No guided reading lessons added to Level {selectedLevel} yet.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStudyMode("flashcards")}
                      className="rounded-xl bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-700"
                    >
                      Practice Level {selectedLevel} Flashcards &rarr;
                    </button>
                    {currentUserId && (
                      <button
                        type="button"
                        onClick={() => {
                          setLessonLevel(selectedLevel);
                          setShowLessonForm(true);
                        }}
                        className="rounded-xl border border-green-300 bg-green-50 text-green-800 px-4 py-2 text-xs font-semibold hover:bg-green-100"
                      >
                        + Add First Lesson Here
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {activeLevelLessons.map((lesson, idx) => {
                    const isDone =
                      (progressMap[makeProgressKey("lesson", lesson.id)] ??
                        0) >= 1;
                    const author = unwrapRelation(lesson.profiles);
                    return (
                      <div
                        key={lesson.id}
                        className={`rounded-2xl border p-5 space-y-3 ${
                          isDone
                            ? "border-green-200 bg-green-50/30"
                            : "border-gray-200 bg-white"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wide text-green-700">
                              Lesson {idx + 1}
                            </span>
                            <h3 className="text-lg font-extrabold text-gray-900">
                              {lesson.title}
                            </h3>
                            {lesson.summary && (
                              <p className="text-sm text-gray-600 mt-0.5">
                                {lesson.summary}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void persistProgress(
                                "lesson",
                                lesson.id,
                                isDone ? 0 : 1
                              )
                            }
                            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold border transition-colors shrink-0 ${
                              isDone
                                ? "bg-green-600 text-white border-green-600 hover:bg-green-700"
                                : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                            }`}
                          >
                            {isDone ? "✓ Completed" : "Mark Completed"}
                          </button>
                        </div>

                        <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-line">
                          {lesson.lesson_body}
                        </p>

                        {lesson.audio_url && (
                          <div className="max-w-md pt-1">
                            <LanguageAudioPlayer src={lesson.audio_url} />
                          </div>
                        )}

                        {lesson.dialect_notes && (
                          <div className="rounded-xl bg-amber-50/70 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950">
                            <span className="font-bold">Dialect Note: </span>
                            {lesson.dialect_notes}
                          </div>
                        )}

                        {lesson.practice_prompt && (
                          <div className="rounded-xl bg-blue-50/70 border border-blue-200 px-3.5 py-2.5 text-xs text-blue-950">
                            <span className="font-bold">Try It Yourself: </span>
                            {lesson.practice_prompt}
                          </div>
                        )}

                        {(author?.display_name ||
                          (currentUserId &&
                            lesson.author_id === currentUserId)) && (
                          <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
                            <span>
                              {author?.display_name
                                ? `Contributed by ${author.display_name}`
                                : "Community Guide"}
                            </span>
                            {currentUserId &&
                              lesson.author_id === currentUserId && (
                                <div className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => startEditLesson(lesson)}
                                    className="font-semibold text-blue-700 hover:underline"
                                  >
                                    Edit Lesson
                                  </button>
                                  {confirmDeleteLessonId === lesson.id ? (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleDeleteLesson(lesson.id)
                                        }
                                        className="font-bold text-red-600 hover:underline"
                                      >
                                        Confirm Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDeleteLessonId(null)
                                        }
                                        className="text-gray-500 hover:text-gray-700"
                                      >
                                        No
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteLessonId(lesson.id)
                                      }
                                      className="text-gray-400 hover:text-red-600"
                                    >
                                      Delete
                                    </button>
                                  )}
                                </div>
                              )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : studyMode === "flashcards" ? (
              activeLevelEntries.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm text-gray-600">
                    No words or phrases recorded for Level {selectedLevel} yet.
                  </p>
                  <Link
                    href="/language"
                    className="inline-block rounded-xl bg-green-700 text-white px-5 py-2 text-xs font-semibold hover:bg-green-800"
                  >
                    + Teach a Word or Phrase in Language House
                  </Link>
                </div>
              ) : (
                <div className="max-w-xl mx-auto space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
                    <span className="font-semibold">
                      Card{" "}
                      {flashcardPool.length > 0 ? safeCardIndex + 1 : 0} of{" "}
                      {flashcardPool.length}
                    </span>
                    <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={unmasteredOnly}
                        onChange={(e) => {
                          setUnmasteredOnly(e.target.checked);
                          setCardIndex(0);
                          setCardFlipped(false);
                        }}
                        className="rounded border-gray-300"
                      />
                      Focus on unmastered cards only
                    </label>
                  </div>

                  {!activeCard ? (
                    <div className="rounded-2xl border border-green-200 bg-green-50 p-8 text-center space-y-3">
                      <p className="text-lg font-bold text-green-900">
                        You&apos;ve mastered every card in Level {selectedLevel}!
                      </p>
                      <div className="flex justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => setUnmasteredOnly(false)}
                          className="rounded-xl border border-green-300 bg-white px-4 py-2 text-xs font-semibold text-green-800"
                        >
                          Review All Cards
                        </button>
                        {selectedLevel < 5 && (
                          <button
                            type="button"
                            onClick={() => handleSelectLevel(selectedLevel + 1)}
                            className="rounded-xl bg-green-700 px-4 py-2 text-xs font-semibold text-white"
                          >
                            Continue to Level {selectedLevel + 1} &rarr;
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="rounded-2xl border-2 border-gray-200 bg-[#fcfaf5] p-6 sm:p-8 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${activeLevelMeta.badgeClass}`}
                          >
                            {activeCard.category.replace(/_/g, " ")}
                          </span>
                          <div className="flex items-center gap-2">
                            {activeCard.dialect && (
                              <span className="text-[11px] font-semibold text-gray-600 bg-white border border-gray-200 px-2.5 py-0.5 rounded-full">
                                {activeCard.dialect} Dialect
                              </span>
                            )}
                            {(progressMap[
                              makeProgressKey("entry", activeCard.id)
                            ] ?? 0) >= 2 && (
                              <span className="text-[11px] font-bold text-green-700 bg-green-100 px-2.5 py-0.5 rounded-full">
                                ✓ Mastered
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-center py-4 space-y-2">
                          <h3 className="text-3xl font-extrabold text-gray-900">
                            {activeCard.word}
                          </h3>
                          {activeCard.pronunciation && (
                            <p className="text-sm font-mono text-gray-500">
                              /{activeCard.pronunciation}/
                            </p>
                          )}
                        </div>

                        {activeCard.audio_url && (
                          <div className="bg-white rounded-xl border border-gray-200 p-3">
                            <LanguageAudioPlayer src={activeCard.audio_url} />
                          </div>
                        )}

                        {cardFlipped ? (
                          <div className="rounded-xl bg-white border border-blue-200 p-4 space-y-2">
                            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                              English Meaning
                            </p>
                            <p className="text-lg font-bold text-gray-900">
                              {activeCard.meaning}
                            </p>
                            {activeCard.example_sentence && (
                              <div className="pt-2 border-t border-gray-100 text-xs text-gray-700 space-y-1">
                                <p className="font-semibold">
                                  &ldquo;{activeCard.example_sentence}&rdquo;
                                </p>
                                {activeCard.example_translation && (
                                  <p className="text-gray-500">
                                    {activeCard.example_translation}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCardFlipped(true)}
                            className="w-full rounded-xl bg-gray-900 text-white py-3 text-sm font-bold hover:bg-gray-800 transition-colors"
                          >
                            Reveal Meaning &amp; Example
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={safeCardIndex === 0}
                            onClick={() => {
                              setCardIndex((i) => Math.max(0, i - 1));
                              setCardFlipped(false);
                            }}
                            className="rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 disabled:opacity-40"
                          >
                            &larr; Prev
                          </button>
                          <button
                            type="button"
                            disabled={safeCardIndex >= flashcardPool.length - 1}
                            onClick={() => {
                              setCardIndex((i) =>
                                Math.min(flashcardPool.length - 1, i + 1)
                              );
                              setCardFlipped(false);
                            }}
                            className="rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 disabled:opacity-40"
                          >
                            Next &rarr;
                          </button>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              void persistProgress("entry", activeCard.id, 1);
                              setCardFlipped(false);
                              if (safeCardIndex < flashcardPool.length - 1) {
                                setCardIndex((i) => i + 1);
                              }
                            }}
                            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            Practice Again
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void persistProgress("entry", activeCard.id, 2);
                              setCardFlipped(false);
                              if (
                                !unmasteredOnly &&
                                safeCardIndex < flashcardPool.length - 1
                              ) {
                                setCardIndex((i) => i + 1);
                              }
                            }}
                            className="rounded-xl bg-green-700 px-4 py-2 text-xs font-bold text-white hover:bg-green-800"
                          >
                            ✓ Mark Mastered
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )
            ) : quizDeck.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-gray-600">
                  Add at least 2 words or phrases in Language House to unlock
                  interactive listening &amp; meaning quizzes.
                </p>
                <Link
                  href="/language"
                  className="inline-block rounded-xl bg-green-700 text-white px-5 py-2 text-xs font-semibold hover:bg-green-800"
                >
                  Open Language House &rarr;
                </Link>
              </div>
            ) : quizFinished ? (
              <div className="max-w-md mx-auto py-8 text-center space-y-4">
                <p className="text-xs font-bold uppercase tracking-widest text-green-700">
                  Quiz Complete
                </p>
                <h3 className="text-3xl font-extrabold text-gray-900">
                  {quizScore} / {quizDeck.length}
                </h3>
                <p className="text-sm text-gray-600">
                  Every correct answer is saved as mastered in your learning
                  journey.
                </p>
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleRestartQuiz}
                    className="rounded-xl bg-blue-600 text-white px-5 py-2.5 text-xs font-bold hover:bg-blue-700"
                  >
                    Play New Round
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudyMode("flashcards")}
                    className="rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Review Flashcards
                  </button>
                </div>
              </div>
            ) : (
              (() => {
                const q = quizDeck[quizIndex];
                if (!q) return null;
                return (
                  <div className="max-w-xl mx-auto space-y-5">
                    <div className="flex items-center justify-between text-xs font-semibold text-gray-600">
                      <span>
                        Question {quizIndex + 1} of {quizDeck.length}
                      </span>
                      <span className="text-green-700">
                        Score: {quizScore}
                      </span>
                    </div>

                    <div className="rounded-2xl border border-gray-200 bg-[#fcfaf5] p-6 text-center space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                        What does this mean in English?
                      </p>
                      <h3 className="text-3xl font-extrabold text-gray-900">
                        {q.entry.word}
                      </h3>
                      {q.entry.pronunciation && (
                        <p className="text-sm font-mono text-gray-500">
                          /{q.entry.pronunciation}/
                        </p>
                      )}
                      {q.entry.audio_url && (
                        <div className="pt-2">
                          <LanguageAudioPlayer src={q.entry.audio_url} />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      {q.options.map((opt) => {
                        const isPicked = selectedOption === opt;
                        const isCorrect = opt === q.correctMeaning;
                        let style =
                          "border-gray-200 bg-white text-gray-800 hover:border-blue-400";
                        if (selectedOption !== null) {
                          if (isCorrect) {
                            style =
                              "border-green-500 bg-green-50 text-green-900 font-bold";
                          } else if (isPicked) {
                            style =
                              "border-red-400 bg-red-50 text-red-900 font-semibold";
                          } else {
                            style =
                              "border-gray-200 bg-gray-50 text-gray-400";
                          }
                        }

                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={selectedOption !== null}
                            onClick={() => handleQuizAnswer(opt)}
                            className={`w-full text-left rounded-xl border px-4 py-3 text-sm transition-colors ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    {selectedOption !== null && (
                      <div className="flex items-center justify-between gap-3 pt-1">
                        <p
                          className={`text-xs font-bold ${
                            selectedOption === q.correctMeaning
                              ? "text-green-700"
                              : "text-red-700"
                          }`}
                        >
                          {selectedOption === q.correctMeaning
                            ? "✓ Well done! Saved as mastered."
                            : `Correct meaning: "${q.correctMeaning}"`}
                        </p>
                        <button
                          type="button"
                          onClick={handleNextQuizQuestion}
                          className="rounded-xl bg-gray-900 text-white px-5 py-2 text-xs font-bold hover:bg-gray-800"
                        >
                          {quizIndex + 1 >= quizDeck.length
                            ? "See Results"
                            : "Next Question →"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
