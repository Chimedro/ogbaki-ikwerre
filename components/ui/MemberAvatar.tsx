"use client";

import { useState } from "react";

interface MemberAvatarProps {
  src?: string | null;
  name?: string | null;
  sizeClass?: string;
}

/**
 * Renders a member's uploaded profile photo with an initial-letter fallback
 * if no photo is set or if loading fails.
 */
export default function MemberAvatar({
  src,
  name,
  sizeClass = "w-10 h-10 text-sm",
}: MemberAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const initial = (name || "M").trim().charAt(0).toUpperCase() || "M";
  const showImage = Boolean(src && failedSrc !== src);

  if (showImage && src) {
    return (
      <img
        src={src}
        alt={name || "Member profile photo"}
        onError={() => setFailedSrc(src)}
        className={`${sizeClass} rounded-full object-cover border border-gray-200 bg-gray-100 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
}
