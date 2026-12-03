"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function RootErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Ogbaki route error:", error);
  }, [error]);

  return (
    <div className="min-h-[75vh] bg-[#fcfaf5] flex items-center justify-center px-6 py-16">
      <div className="max-w-lg w-full bg-white rounded-2xl border border-red-200 p-8 sm:p-10 shadow-sm text-center space-y-6">
        <div className="w-14 h-14 mx-auto rounded-full bg-red-50 text-red-700 font-bold text-2xl flex items-center justify-center border border-red-200">
          !
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-extrabold text-gray-900">
            Something Went Wrong Loading This Page
          </h1>
          <p className="text-sm text-gray-600 leading-relaxed">
            A temporary connection or data issue interrupted loading. You can
            retry safely without losing your account session.
          </p>
          {error.digest && (
            <p className="text-[11px] font-mono text-gray-400">
              Reference ID: {error.digest}
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => retry()}
            className="rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
          >
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}
