"use client";

import MemberAvatar from "@/components/ui/MemberAvatar";
import {
  formatRemaining24h,
  formatStatusAge,
  type StatusAuthorGroup,
} from "@/components/chat/statusUtils";
import type { MemberStatus } from "@/types/database";

function statusTypeSummary(status: MemberStatus): string {
  switch (status.status_type) {
    case "video":
      return "🎬 Video status";
    case "image":
      return "📷 Photo status";
    case "link":
      return `🔗 ${status.link_title || "Shared a link"}`;
    default:
      return status.text_content
        ? status.text_content.slice(0, 40)
        : "Aa Text status";
  }
}

interface StatusStripProps {
  myName: string;
  myAvatar: string | null;
  myStatuses: MemberStatus[];
  friendGroups: StatusAuthorGroup[];
  onOpenComposer: () => void;
  onViewMyStatus: () => void;
  onViewFriendGroup: (groupIndex: number) => void;
}

export function StatusStrip({
  myName,
  myAvatar,
  myStatuses,
  friendGroups,
  onOpenComposer,
  onViewMyStatus,
  onViewFriendGroup,
}: StatusStripProps) {
  const hasMine = myStatuses.length > 0;

  return (
    <div className="px-3 py-2 border-b border-gray-200 bg-white shrink-0">
      <div className="flex items-center gap-3 overflow-x-auto pb-0.5 no-scrollbar">
        {/* My Status Circle */}
        <div className="flex flex-col items-center gap-1 shrink-0 w-14">
          <div className="relative">
            <button
              type="button"
              onClick={hasMine ? onViewMyStatus : onOpenComposer}
              className={`rounded-full p-[2px] ${
                hasMine
                  ? "bg-gradient-to-tr from-emerald-500 to-teal-400"
                  : "border-2 border-dashed border-gray-300"
              }`}
              title={hasMine ? "View my status" : "Post 24h status"}
            >
              <div className="rounded-full bg-white p-[1.5px]">
                <MemberAvatar
                  src={myAvatar}
                  name={myName}
                  sizeClass="w-10 h-10 text-xs"
                />
              </div>
            </button>
            <button
              type="button"
              onClick={onOpenComposer}
              aria-label="Add new status"
              title="Post new status"
              className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-emerald-600 text-white border-2 border-white flex items-center justify-center text-xs font-extrabold leading-none hover:bg-emerald-700"
            >
              +
            </button>
          </div>
          <span className="text-[10px] font-semibold text-gray-700 truncate w-full text-center">
            My Status
          </span>
        </div>

        {/* Friend Status Circles */}
        {friendGroups.map((group, idx) => (
          <button
            key={group.authorId}
            type="button"
            onClick={() => onViewFriendGroup(idx)}
            className="flex flex-col items-center gap-1 shrink-0 w-14 text-center"
            title={`${group.authorName} (${group.statuses.length})`}
          >
            <div
              className={`rounded-full p-[2px] ${
                group.hasUnviewed
                  ? "bg-gradient-to-tr from-emerald-500 to-green-400"
                  : "bg-gray-300"
              }`}
            >
              <div className="rounded-full bg-white p-[1.5px]">
                <MemberAvatar
                  src={group.authorAvatar}
                  name={group.authorName}
                  sizeClass="w-10 h-10 text-xs"
                />
              </div>
            </div>
            <span className="text-[10px] font-medium text-gray-700 truncate w-full">
              {group.authorName.split(" ")[0]}
            </span>
          </button>
        ))}

        {friendGroups.length === 0 && (
          <button
            type="button"
            onClick={onOpenComposer}
            className="text-left rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900 shrink-0"
          >
            <span className="font-bold block">Share a 24h Status</span>
            <span className="text-emerald-700">Text, photo, video or link</span>
          </button>
        )}
      </div>
    </div>
  );
}

interface StatusTabListProps {
  myName: string;
  myAvatar: string | null;
  myStatuses: MemberStatus[];
  friendGroups: StatusAuthorGroup[];
  onOpenComposer: () => void;
  onViewMyStatus: () => void;
  onViewFriendGroup: (groupIndex: number) => void;
}

export function StatusTabList({
  myName,
  myAvatar,
  myStatuses,
  friendGroups,
  onOpenComposer,
  onViewMyStatus,
  onViewFriendGroup,
}: StatusTabListProps) {
  const latestMine = myStatuses[myStatuses.length - 1] ?? null;
  const recentGroups = friendGroups
    .map((group, index) => ({ group, index }))
    .filter((item) => item.group.hasUnviewed);
  const viewedGroups = friendGroups
    .map((group, index) => ({ group, index }))
    .filter((item) => !item.group.hasUnviewed);

  return (
    <div className="divide-y divide-gray-100">
      {/* My Status Card */}
      <div className="p-3 bg-white flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={latestMine ? onViewMyStatus : onOpenComposer}
          className="flex items-center gap-3 min-w-0 flex-1 text-left"
        >
          <div
            className={`rounded-full p-[2.5px] shrink-0 ${
              latestMine
                ? "bg-gradient-to-tr from-emerald-500 to-teal-400"
                : "border-2 border-dashed border-gray-300"
            }`}
          >
            <div className="rounded-full bg-white p-[1.5px]">
              <MemberAvatar
                src={myAvatar}
                name={myName}
                sizeClass="w-11 h-11 text-sm"
              />
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-900">My Status</p>
            <p className="text-xs text-gray-500 truncate">
              {latestMine
                ? `${myStatuses.length} active • ${formatStatusAge(
                    latestMine.created_at
                  )} (${formatRemaining24h(latestMine.expires_at)})`
                : "Tap to post text, photo, video or link (24h)"}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenComposer}
          className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white shrink-0"
        >
          + Add
        </button>
      </div>

      {/* Recent Unviewed Updates */}
      {recentGroups.length > 0 && (
        <div>
          <p className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50/60">
            Recent Updates
          </p>
          <div className="divide-y divide-gray-100">
            {recentGroups.map(({ group, index }) => {
              const latest = group.statuses[group.statuses.length - 1];
              return (
                <button
                  key={group.authorId}
                  type="button"
                  onClick={() => onViewFriendGroup(index)}
                  className="w-full p-3 flex items-center gap-3 text-left hover:bg-emerald-50/40 transition-colors"
                >
                  <div className="rounded-full p-[2.5px] bg-gradient-to-tr from-emerald-500 to-green-400 shrink-0">
                    <div className="rounded-full bg-white p-[1.5px]">
                      <MemberAvatar
                        src={group.authorAvatar}
                        name={group.authorName}
                        sizeClass="w-10 h-10 text-xs"
                      />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-gray-900 truncate">
                        {group.authorName}
                      </p>
                      <span className="text-[11px] text-emerald-700 font-semibold shrink-0">
                        {formatStatusAge(latest.created_at)}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 truncate">
                      {statusTypeSummary(latest)}
                      {group.statuses.length > 1
                        ? ` (${group.statuses.length} updates)`
                        : ""}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Viewed Updates */}
      {viewedGroups.length > 0 && (
        <div>
          <p className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-gray-500 bg-gray-50">
            Viewed Updates
          </p>
          <div className="divide-y divide-gray-100">
            {viewedGroups.map(({ group, index }) => {
              const latest = group.statuses[group.statuses.length - 1];
              return (
                <button
                  key={group.authorId}
                  type="button"
                  onClick={() => onViewFriendGroup(index)}
                  className="w-full p-3 flex items-center gap-3 text-left hover:bg-gray-50 transition-colors"
                >
                  <div className="rounded-full p-[2.5px] bg-gray-300 shrink-0">
                    <div className="rounded-full bg-white p-[1.5px]">
                      <MemberAvatar
                        src={group.authorAvatar}
                        name={group.authorName}
                        sizeClass="w-10 h-10 text-xs"
                      />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-800 truncate">
                        {group.authorName}
                      </p>
                      <span className="text-[11px] text-gray-400 shrink-0">
                        {formatStatusAge(latest.created_at)}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 truncate">
                      {statusTypeSummary(latest)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {friendGroups.length === 0 && (
        <div className="p-6 text-center text-xs text-gray-500 space-y-2">
          <p>No active friend statuses in the last 24 hours.</p>
          <button
            type="button"
            onClick={onOpenComposer}
            className="text-emerald-700 font-bold hover:underline"
          >
            Be the first to post a 24h status &rarr;
          </button>
        </div>
      )}
    </div>
  );
}
