"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { unwrapRelation, type Meeting } from "@/types/database";

export default function MeetingsHallPage() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [rsvpCounts, setRsvpCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [typeFilter, setTypeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const supabase = createClient();
      const [{ data: meetData }, { data: attendeeData }] = await Promise.all([
        supabase
          .from("meetings")
          .select("*, organizations(name, lineage_nodes(name, slug))")
          .order("meeting_date", { ascending: true }),
        supabase.from("meeting_attendees").select("meeting_id"),
      ]);

      if (cancelled) return;
      if (meetData) setMeetings(meetData as Meeting[]);
      if (attendeeData) {
        const counts: Record<string, number> = {};
        attendeeData.forEach((row) => {
          counts[row.meeting_id] = (counts[row.meeting_id] || 0) + 1;
        });
        setRsvpCounts(counts);
      }
      setNowMs(Date.now());
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    const list = meetings.filter((m) => {
      const ts = new Date(m.meeting_date).getTime();
      const isPast = m.status === "completed" || ts < nowMs;
      if (tab === "upcoming" && isPast) return false;
      if (tab === "past" && !isPast) return false;

      if (typeFilter && (m.meeting_type || "general_meeting") !== typeFilter) {
        return false;
      }

      if (!q) return true;
      const org = unwrapRelation(m.organizations);
      return (
        m.title.toLowerCase().includes(q) ||
        (org?.name || "").toLowerCase().includes(q) ||
        (m.host_name || "").toLowerCase().includes(q) ||
        (m.location || "").toLowerCase().includes(q)
      );
    });

    if (tab === "past") {
      return [...list].sort(
        (a, b) =>
          new Date(b.meeting_date).getTime() -
          new Date(a.meeting_date).getTime(),
      );
    }
    return list;
  }, [meetings, tab, typeFilter, search, nowMs]);

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-6">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold text-gray-900">
              The Community Meeting Hall
            </h1>
            <p className="text-gray-600 mt-2 max-w-2xl">
              Follow family, kitchen, council, and general meetings across
              Iwhuruohna—complete with agendas, representatives, minutes, and
              decisions.
            </p>
          </div>
          <div className="flex gap-3">
            <Link
              href="/organizations"
              className="px-4 py-2 border border-gray-300 bg-white text-gray-800 text-sm font-semibold rounded-lg hover:bg-gray-50"
            >
              Organizations
            </Link>
            <Link
              href="/admin/governance"
              className="px-4 py-2 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-gray-800"
            >
              Schedule Meeting
            </Link>
          </div>
        </div>

        {/* Tabs + Filters */}
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center">
          <div className="inline-flex bg-gray-100 p-1 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab("upcoming")}
              className={`px-4 py-2 rounded-md transition-colors ${
                tab === "upcoming"
                  ? "bg-white text-gray-900 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Upcoming Gatherings
            </button>
            <button
              type="button"
              onClick={() => setTab("past")}
              className={`px-4 py-2 rounded-md transition-colors ${
                tab === "past"
                  ? "bg-white text-gray-900 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Past &amp; Minutes Archive
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 flex-1 md:max-w-lg">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, host, organization..."
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm text-black"
            />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white"
            >
              <option value="">All Meeting Types</option>
              <option value="general_meeting">General Meeting</option>
              <option value="representative_meeting">
                Representative Meeting
              </option>
              <option value="council_meeting">Council of Chiefs</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-gray-500">
            Loading meetings...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white p-12 text-center rounded-xl border border-gray-200 text-gray-500">
            No {tab} meetings found.
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((meet) => {
              const org = unwrapRelation(meet.organizations);
              const node = unwrapRelation(org?.lineage_nodes);
              const count = rsvpCounts[meet.id] || 0;

              return (
                <Link
                  href={`/meetings/${meet.id}`}
                  key={meet.id}
                  className="block bg-white p-6 rounded-xl border border-gray-200 shadow-sm hover:border-blue-400 hover:shadow-md transition-all"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold uppercase tracking-wider text-blue-700">
                          {org?.name || "Community Body"}
                        </span>
                        <span className="px-2 py-0.5 bg-gray-100 text-gray-700 rounded uppercase font-semibold">
                          {(meet.meeting_type || "general_meeting").replace(
                            /_/g,
                            " ",
                          )}
                        </span>
                        {node?.name && (
                          <span className="text-gray-500">• 📍 {node.name}</span>
                        )}
                      </div>

                      <h2 className="text-2xl font-bold text-gray-900">
                        {meet.title}
                      </h2>

                      <div className="flex flex-wrap gap-4 text-xs text-gray-600 pt-1">
                        <span>
                          📅 {new Date(meet.meeting_date).toLocaleString()}
                        </span>
                        {meet.location && <span>🏛️ {meet.location}</span>}
                        {meet.host_name && (
                          <span>🤝 Hosted by {meet.host_name}</span>
                        )}
                        {meet.chairperson_name && (
                          <span>🪑 Chair: {meet.chairperson_name}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex md:flex-col items-center md:items-end justify-between gap-2 flex-shrink-0">
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-green-50 text-green-800 border border-green-100">
                        {count} {count === 1 ? "Attendee" : "Attendees"}
                      </span>
                      <span className="text-sm font-semibold text-blue-600">
                        Open Meeting Room &rarr;
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
