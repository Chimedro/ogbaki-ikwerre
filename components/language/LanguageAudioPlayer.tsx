"use client";

import { useState, useEffect, useRef } from "react";
import { aiffToWavBlob } from "@/lib/audio/audioUtils";

interface FallbackState {
  forSrc: string;
  url: string | null;
  status: "idle" | "converting" | "error";
}

export default function LanguageAudioPlayer({ src }: { src: string }) {
  const [fallback, setFallback] = useState<FallbackState | null>(null);
  const triedSrcRef = useRef<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const resolvedSrc =
    fallback && fallback.forSrc === src && fallback.url ? fallback.url : src;
  const status =
    fallback && fallback.forSrc === src ? fallback.status : "idle";

  const handleAudioError = async () => {
    if (triedSrcRef.current === src) {
      setFallback({ forSrc: src, url: null, status: "error" });
      return;
    }
    triedSrcRef.current = src;
    setFallback({ forSrc: src, url: null, status: "converting" });

    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buffer = await res.arrayBuffer();
      const wavBlob = aiffToWavBlob(buffer);
      if (!wavBlob) {
        setFallback({ forSrc: src, url: null, status: "error" });
        return;
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const url = URL.createObjectURL(wavBlob);
      objectUrlRef.current = url;
      setFallback({ forSrc: src, url, status: "idle" });
    } catch {
      setFallback({ forSrc: src, url: null, status: "error" });
    }
  };

  return (
    <div className="space-y-1">
      <audio
        controls
        preload="metadata"
        src={resolvedSrc}
        onError={handleAudioError}
        className="w-full h-9"
      />
      {status === "converting" && (
        <p className="text-[11px] text-amber-700">
          Decoding audio stream for playback...
        </p>
      )}
      {status === "error" && (
        <p className="text-[11px] text-red-600">
          Browser could not decode this audio file. Please re-record with the
          mic or upload an MP3, WAV, or M4A file.
        </p>
      )}
    </div>
  );
}
