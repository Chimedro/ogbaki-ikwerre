"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { UNREAD_SYNC_EVENT } from "@/lib/unreadSync";

const PRIMARY_LINKS = [
  { href: "/", label: "Home" },
  { href: "/explore", label: "Knowledge Map" },
  { href: "/roots", label: "Find My Roots" },
  { href: "/roots/my-lineage", label: "My Lineage" },
  { href: "/people", label: "People" },
  { href: "/museum", label: "Archive" },
  { href: "/stories", label: "Stories" },
];

const MORE_LINKS = [
  { href: "/feed", label: "Town Square Feed" },
  { href: "/youth", label: "Youth & Creators Hub" },
  { href: "/connect", label: "Member Network" },
  { href: "/messages", label: "Messages" },
  { href: "/exhibitions", label: "Virtual Exhibitions" },
  { href: "/timeline", label: "Historical Timeline" },
  { href: "/museum/map", label: "Cultural Map" },
  { href: "/organizations", label: "Organizations" },
  { href: "/meetings", label: "Meetings Hall" },
  { href: "/leadership", label: "Leadership" },
  { href: "/projects", label: "Community Projects" },
  { href: "/events", label: "Cultural Calendar" },
  { href: "/language", label: "Language House" },
  { href: "/language/learn", label: "Ikwerre Academy" },
  { href: "/kinship", label: "Kinship Builder" },
  { href: "/opportunities", label: "Youth & Opportunities" },
  { href: "/marketplace", label: "Marketplace" },
  { href: "/admin", label: "Verification Admin" },
];

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const latestReqRef = useRef(0);

  const loadUnreadState = useCallback(async () => {
    const reqId = ++latestReqRef.current;
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    let count = 0;
    let dmCount = 0;
    if (user) {
      const [notifRes, dmRes, membershipRes, readRes] = await Promise.all([
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("recipient_id", user.id)
          .eq("is_read", false),
        supabase
          .from("direct_messages")
          .select("id", { count: "exact", head: true })
          .eq("recipient_id", user.id)
          .eq("is_read", false),
        supabase
          .from("organization_memberships")
          .select("organization_id")
          .eq("profile_id", user.id)
          .eq("status", "active"),
        supabase
          .from("organization_chat_reads")
          .select("organization_id, last_read_at")
          .eq("profile_id", user.id),
      ]);
      count = notifRes.count ?? 0;
      dmCount = dmRes.count ?? 0;

      const orgIds = (membershipRes.data ?? []).map(
        (m: { organization_id: string }) => m.organization_id
      );
      if (orgIds.length > 0) {
        const readByOrg = new Map(
          (readRes.data ?? []).map(
            (r: { organization_id: string; last_read_at: string }) => [
              r.organization_id,
              r.last_read_at,
            ]
          )
        );
        const { data: grpMsgs } = await supabase
          .from("organization_messages")
          .select("organization_id, sender_id, created_at")
          .in("organization_id", orgIds)
          .neq("sender_id", user.id);

        const unreadGroupCount = (grpMsgs ?? []).filter(
          (msg: {
            organization_id: string;
            sender_id: string;
            created_at: string;
          }) => {
            const lastRead = readByOrg.get(msg.organization_id) || "1970-01-01";
            return (
              new Date(msg.created_at).getTime() >
              new Date(lastRead).getTime()
            );
          }
        ).length;

        dmCount += unreadGroupCount;
      }
    }
    return {
      reqId,
      userId: user?.id ?? null,
      email: user?.email ?? null,
      count,
      dmCount,
    };
  }, [supabase]);

  const applyUnreadState = useCallback(
    (res: {
      reqId: number;
      userId: string | null;
      email: string | null;
      count: number;
      dmCount: number;
    }) => {
      if (res.reqId !== latestReqRef.current) return;
      setUserId(res.userId);
      setUserEmail(res.email);
      setUnreadCount(res.count);
      setUnreadMessages(res.dmCount);
      setAuthLoaded(true);
    },
    []
  );

  useEffect(() => {
    let cancelled = false;

    const refresh = () => {
      loadUnreadState().then((res) => {
        if (!cancelled) applyUnreadState(res);
      });
    };

    refresh();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };

    window.addEventListener(UNREAD_SYNC_EVENT, refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", handleVisibility);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        latestReqRef.current += 1;
        setUserId(null);
        setUserEmail(null);
        setUnreadCount(0);
        setUnreadMessages(0);
        setAuthLoaded(true);
        return;
      }
      refresh();
    });

    return () => {
      cancelled = true;
      window.removeEventListener(UNREAD_SYNC_EVENT, refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", handleVisibility);
      subscription.unsubscribe();
    };
  }, [supabase, pathname, loadUnreadState, applyUnreadState]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const syncCounts = () => {
      loadUnreadState().then((res) => {
        if (!cancelled) applyUnreadState(res);
      });
    };

    const channel = supabase
      .channel(`navbar-unread-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "direct_messages",
          filter: `recipient_id=eq.${userId}`,
        },
        syncCounts
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "organization_messages",
        },
        (payload) => {
          const senderId = (payload.new as { sender_id?: string }).sender_id;
          if (senderId !== userId) syncCounts();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "organization_messages",
        },
        syncCounts
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [supabase, userId, loadUnreadState, applyUnreadState]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUserId(null);
    setUserEmail(null);
    setUnreadCount(0);
    setUnreadMessages(0);
    setMobileOpen(false);
    router.push("/");
    router.refresh();
  };

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/roots") return pathname === "/roots";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <nav className="bg-gray-900 text-white border-b border-gray-800 sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <Link
          href="/"
          className="text-lg sm:text-xl font-bold tracking-tight flex items-center gap-2.5 flex-shrink-0"
        >
          <span className="w-6 h-6 bg-blue-600 rounded-sm flex items-center justify-center text-xs font-black">
            O
          </span>
          <span>Ogbaki-Ikwerre</span>
        </Link>

        {/* Desktop Links */}
        <div className="hidden lg:flex items-center gap-6 text-sm font-medium text-gray-300">
          {PRIMARY_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`transition-colors whitespace-nowrap ${
                isActive(link.href)
                  ? "text-white font-semibold"
                  : "hover:text-white"
              }`}
            >
              {link.label}
            </Link>
          ))}

          {/* Secondary / V2+ Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((prev) => !prev)}
              onBlur={() => setTimeout(() => setMoreOpen(false), 150)}
              className="hover:text-white transition-colors flex items-center gap-1 whitespace-nowrap"
            >
              Community
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>
            {moreOpen && (
              <div className="absolute right-0 mt-3 w-56 max-h-[75vh] overflow-y-auto overscroll-contain bg-gray-900 border border-gray-700 rounded-xl shadow-xl py-2 z-50">
                {MORE_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex items-center justify-between gap-2 px-4 py-2 text-sm transition-colors ${
                      isActive(link.href)
                        ? "bg-gray-800 text-white font-semibold"
                        : "text-gray-300 hover:bg-gray-800 hover:text-white"
                    }`}
                  >
                    <span>{link.label}</span>
                    {link.href === "/messages" && unreadMessages > 0 && (
                      <span className="min-w-5 h-5 px-1.5 rounded-full bg-green-500 text-white text-[11px] font-bold inline-flex items-center justify-center">
                        {unreadMessages > 99 ? "99+" : unreadMessages}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-3">
          <Link
            href="/search"
            aria-label="Global Search"
            className={`p-2 rounded-lg transition-colors ${
              isActive("/search")
                ? "bg-gray-800 text-white"
                : "text-gray-300 hover:text-white hover:bg-gray-800"
            }`}
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </Link>

          {authLoaded && userEmail && (
            <>
              <Link
                href="/messages"
                aria-label="Messages"
                className={`relative p-2 rounded-lg transition-colors ${
                  isActive("/messages")
                    ? "bg-gray-800 text-white"
                    : "text-gray-300 hover:text-white hover:bg-gray-800"
                }`}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                  />
                </svg>
                {unreadMessages > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-green-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadMessages > 9 ? "9+" : unreadMessages}
                  </span>
                )}
              </Link>

              <Link
                href="/notifications"
                aria-label="Notifications"
                className={`relative p-2 rounded-lg transition-colors ${
                  isActive("/notifications")
                    ? "bg-gray-800 text-white"
                    : "text-gray-300 hover:text-white hover:bg-gray-800"
                }`}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                  />
                </svg>
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-blue-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </Link>
            </>
          )}

          {authLoaded && (
            <div className="hidden sm:flex items-center gap-2">
              {userEmail ? (
                <>
                  <Link
                    href="/profile"
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive("/profile")
                        ? "bg-blue-600 text-white"
                        : "bg-gray-800 text-gray-200 hover:bg-gray-700"
                    }`}
                  >
                    My Ogbaki
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-gray-800 transition-colors"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <Link
                  href="/auth"
                  className="px-4 py-1.5 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                >
                  Enter Homeland
                </Link>
              )}
            </div>
          )}

          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle Menu"
            className="lg:hidden p-2 rounded-lg text-gray-300 hover:text-white hover:bg-gray-800"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              {mobileOpen ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 12h16M4 18h16"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="lg:hidden max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-t border-gray-800 bg-gray-900 px-4 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {PRIMARY_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={`px-3 py-2 rounded-lg text-sm font-medium ${
                  isActive(link.href)
                    ? "bg-blue-600 text-white"
                    : "text-gray-300 hover:bg-gray-800 hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="border-t border-gray-800 pt-3">
            <p className="text-xs uppercase tracking-wider text-gray-500 font-semibold mb-2 px-1">
              Community & Tools
            </p>
            <div className="grid grid-cols-2 gap-2">
              {MORE_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-xs text-gray-300 hover:bg-gray-800 hover:text-white"
                >
                  <span>{link.label}</span>
                  {link.href === "/messages" && unreadMessages > 0 && (
                    <span className="min-w-4 h-4 px-1 rounded-full bg-green-500 text-white text-[10px] font-bold inline-flex items-center justify-center">
                      {unreadMessages > 99 ? "99+" : unreadMessages}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          </div>

          <div className="border-t border-gray-800 pt-3 flex items-center justify-between">
            {userEmail ? (
              <>
                <Link
                  href="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-gray-800 text-white"
                >
                  My Ogbaki
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-red-300 hover:bg-gray-800"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <Link
                href="/auth"
                onClick={() => setMobileOpen(false)}
                className="w-full text-center px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white"
              >
                Enter the Homeland
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
