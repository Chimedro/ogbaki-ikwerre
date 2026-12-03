"use client";

import { useState, useRef, useEffect } from "react";
import { audioBufferToWavBlob } from "@/lib/audio/audioUtils";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";

interface AudioRecorderFieldProps {
  label?: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
}

/**
 * Reusable microphone voice recorder + audio file picker with instant preview.
 */
export default function AudioRecorderField({
  label = "Voice Recording or Audio File (Optional)",
  file,
  onFileChange,
}: AudioRecorderFieldProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const clearSelection = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    onFileChange(null);
  };

  const handlePickedFile = (picked: File | null) => {
    clearSelection();
    if (!picked) return;
    onFileChange(picked);
    setPreviewUrl(URL.createObjectURL(picked));
  };

  const startRecording = async () => {
    setErrorMsg(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setErrorMsg("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      clearSelection();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        const rawBlob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        let finalBlob: Blob = rawBlob;
        let finalName = "oral-story.webm";
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const ctx = new AudioCtx();
          const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
          finalBlob = audioBufferToWavBlob(decoded);
          finalName = "oral-story.wav";
          await ctx.close();
        } catch {
          // Keep native MediaRecorder stream if decodeAudioData fails
        }

        const recorded = new File([finalBlob], finalName, {
          type: finalBlob.type,
        });
        onFileChange(recorded);
        setPreviewUrl(URL.createObjectURL(recorded));
      };

      recorder.start();
      setIsRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Microphone permission denied."
      );
    }
  };

  const stopRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-gray-700">{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        {!isRecording ? (
          <button
            type="button"
            onClick={startRecording}
            className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
          >
            Record Elder / Story
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="rounded-lg bg-gray-900 px-3.5 py-2 text-xs font-semibold text-white animate-pulse"
          >
            Stop ({seconds}s)
          </button>
        )}

        <label className="cursor-pointer rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">
          Upload Audio File
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => handlePickedFile(e.target.files?.[0] ?? null)}
            className="hidden"
          />
        </label>

        {file && (
          <button
            type="button"
            onClick={clearSelection}
            className="text-xs text-gray-500 hover:text-red-600"
          >
            Clear
          </button>
        )}
      </div>

      {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}

      {file && previewUrl && (
        <div className="rounded-lg border border-green-200 bg-green-50/50 p-2">
          <p className="text-[11px] font-medium text-green-800 mb-1">
            Attached: {file.name}
          </p>
          <LanguageAudioPlayer src={previewUrl} />
        </div>
      )}
    </div>
  );
}
