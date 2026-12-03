"use client";

import { useState, useEffect, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const subscribeNoop = () => () => {};

const subscribeStandalone = (cb: () => void) => {
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const getStandaloneSnapshot = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

const getIsIosSnapshot = () =>
  /iPad|iPhone|iPod/.test(window.navigator.userAgent);

export default function InstallAppButton() {
  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    () => true
  );
  const isIos = useSyncExternalStore(
    subscribeNoop,
    getIsIosSnapshot,
    () => false
  );
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setDeferredPrompt(null);
      setShowIosGuide(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  if (isStandalone || (!deferredPrompt && !isIos)) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }
    if (isIos) {
      setShowIosGuide((prev) => !prev);
    }
  };

  return (
    <div className="mt-4 space-y-2">
      <button
        type="button"
        onClick={handleInstallClick}
        className="inline-flex items-center gap-2 rounded-lg border border-gray-700 bg-gray-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-gray-700 transition-colors"
      >
        <span>📲</span>
        <span>Add Ogbaki to Home Screen</span>
      </button>

      {showIosGuide && (
        <p className="text-xs text-gray-300 bg-gray-800/80 border border-gray-700 rounded-lg px-3 py-2 leading-relaxed">
          On iPhone/iPad: tap Safari&apos;s <strong>Share</strong> button, then
          select <strong>Add to Home Screen</strong>.
        </p>
      )}
    </div>
  );
}
