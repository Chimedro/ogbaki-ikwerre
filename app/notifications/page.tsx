"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { notifyUnreadSync } from "@/lib/unreadSync";
import type { Notification } from "@/types/database";

export default function NotificationsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);

  const fetchNotifications = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { userId: null, rows: [] as Notification[] };
    }

    const { data } = await supabase
      .from("notifications")
      .select("id, recipient_id, actor_id, type, title, body, link_url, is_read, created_at")
      .eq("recipient_id", user.id)
      .order("created_at", { ascending: false });

    return {
      userId: user.id,
      rows: (data as Notification[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchNotifications().then((res) => {
      if (cancelled) return;
      setUserId(res.userId);
      setNotifications(res.rows);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchNotifications]);

  const handleMarkRead = async (id: string) => {
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id);
    if (!error) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      notifyUnreadSync();
    }
  };

  const handleMarkAllRead = async () => {
    if (!userId) return;
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("recipient_id", userId)
      .eq("is_read", false);
    if (!error) {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      notifyUnreadSync();
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase
      .from("notifications")
      .delete()
      .eq("id", id);
    if (!error) {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      notifyUnreadSync();
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const visible =
    filter === "unread"
      ? notifications.filter((n) => !n.is_read)
      : notifications;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#fcfaf5] flex items-center justify-center text-gray-500">
        Loading notifications...
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="min-h-screen bg-[#fcfaf5] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl border border-gray-200 text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
          <p className="text-sm text-gray-600">
            Sign in to view connection requests, post replies, and community
            updates.
          </p>
          <Link
            href="/auth"
            className="inline-block rounded-lg bg-gray-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-1">
              Community Inbox
            </p>
            <h1 className="text-3xl font-extrabold text-gray-900">
              Notifications{" "}
              {unreadCount > 0 && (
                <span className="ml-2 text-sm font-bold px-2.5 py-0.5 rounded-full bg-blue-600 text-white align-middle">
                  {unreadCount} new
                </span>
              )}
            </h1>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Mark all as read
            </button>
          )}
        </div>

        <div className="inline-flex bg-gray-200/70 p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-4 py-1.5 rounded-lg ${
              filter === "all" ? "bg-white text-gray-900 shadow-xs" : "text-gray-600"
            }`}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("unread")}
            className={`px-4 py-1.5 rounded-lg ${
              filter === "unread"
                ? "bg-white text-gray-900 shadow-xs"
                : "text-gray-600"
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center space-y-2">
            <p className="font-semibold text-gray-700">
              {filter === "unread"
                ? "You are all caught up!"
                : "No notifications yet."}
            </p>
            <p className="text-sm text-gray-500">
              Connect with kinsfolk in the{" "}
              <Link href="/connect" className="text-blue-700 underline">
                Member Network
              </Link>{" "}
              or join discussions in{" "}
              <Link href="/feed" className="text-blue-700 underline">
                Town Square
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl border p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  item.is_read
                    ? "bg-white border-gray-200"
                    : "bg-blue-50/70 border-blue-200"
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {!item.is_read && (
                      <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                    )}
                    <h3 className="font-bold text-gray-900 text-sm">
                      {item.title}
                    </h3>
                  </div>
                  {item.body && (
                    <p className="text-sm text-gray-600">{item.body}</p>
                  )}
                  <p className="text-xs text-gray-400">
                    {new Date(item.created_at).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {item.link_url && (
                    <Link
                      href={item.link_url}
                      onClick={() => {
                        if (!item.is_read) handleMarkRead(item.id);
                      }}
                      className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-800"
                    >
                      Open
                    </Link>
                  )}
                  {!item.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(item.id)}
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="text-xs text-gray-400 hover:text-red-600"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
