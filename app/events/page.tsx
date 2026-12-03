"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { unwrapRelation } from "@/types/database";

interface EventRow {
  id: string;
  title: string;
  description: string | null;
  event_type: string;
  event_date: string;
  location: string | null;
  lineage_node_id: string | null;
  organizer_id: string | null;
  profiles: { display_name: string | null } | { display_name: string | null }[] | null;
  lineage_nodes: { name: string } | { name: string }[] | null;
}

interface EventRsvpRow {
  id: string;
  event_id: string;
  profile_id: string;
  status: string;
}

interface LineageOption {
  id: string;
  name: string;
  node_type: string;
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  festival: "Cultural Festival",
  ceremony: "Traditional Ceremony",
  conference: "Conference & Summit",
  workshop: "Language / Heritage Workshop",
  meeting: "Community Assembly",
  other: "Community Gathering",
};

export default function EventsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [rsvps, setRsvps] = useState<EventRsvpRow[]>([]);
  const [nodes, setNodes] = useState<LineageOption[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(0);

  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rsvpPendingId, setRsvpPendingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState("festival");
  const [eventDate, setEventDate] = useState("");
  const [location, setLocation] = useState("");
  const [lineageNodeId, setLineageNodeId] = useState("");

  const fetchCalendarData = useCallback(async () => {
    const [authRes, eventsRes, rsvpsRes, nodesRes] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from("events")
        .select(
          "id, title, description, event_type, event_date, location, lineage_node_id, organizer_id, profiles(display_name), lineage_nodes(name)"
        )
        .order("event_date", { ascending: true }),
      supabase.from("event_rsvps").select("id, event_id, profile_id, status"),
      supabase
        .from("lineage_nodes")
        .select("id, name, node_type")
        .order("name"),
    ]);

    return {
      userId: authRes.data.user?.id ?? null,
      events: (eventsRes.data as EventRow[] | null) ?? [],
      rsvps: (rsvpsRes.data as EventRsvpRow[] | null) ?? [],
      nodes: (nodesRes.data as LineageOption[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchCalendarData().then((data) => {
      if (cancelled) return;
      setCurrentUserId(data.userId);
      setEvents(data.events);
      setRsvps(data.rsvps);
      setNodes(data.nodes);
      setNowMs(Date.now());
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchCalendarData]);

  const reloadData = async () => {
    const data = await fetchCalendarData();
    setCurrentUserId(data.userId);
    setEvents(data.events);
    setRsvps(data.rsvps);
    setNodes(data.nodes);
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !title.trim() || !eventDate) return;

    setSubmitting(true);
    setFeedback(null);

    const parsedDate = new Date(eventDate);
    const { error } = await supabase.from("events").insert({
      title: title.trim(),
      description: description.trim() || null,
      event_type: eventType,
      event_date: parsedDate.toISOString(),
      location: location.trim() || null,
      lineage_node_id: lineageNodeId || null,
      organizer_id: currentUserId,
    });

    if (error) {
      setFeedback(`Error posting event: ${error.message}`);
    } else {
      setTitle("");
      setDescription("");
      setEventType("festival");
      setEventDate("");
      setLocation("");
      setLineageNodeId("");
      setShowForm(false);
      setFeedback("Event added to the Iwhuruohna Cultural Calendar.");
      await reloadData();
    }

    setSubmitting(false);
  };

  const handleToggleRsvp = async (eventId: string) => {
    if (!currentUserId) return;
    setRsvpPendingId(eventId);
    setFeedback(null);

    const existing = rsvps.find(
      (r) => r.event_id === eventId && r.profile_id === currentUserId
    );

    if (existing) {
      const { error } = await supabase
        .from("event_rsvps")
        .delete()
        .eq("id", existing.id);
      if (error) {
        setFeedback(`Could not cancel RSVP: ${error.message}`);
      } else {
        setRsvps((prev) => prev.filter((r) => r.id !== existing.id));
      }
    } else {
      const { data, error } = await supabase
        .from("event_rsvps")
        .insert({
          event_id: eventId,
          profile_id: currentUserId,
          status: "going",
        })
        .select("id, event_id, profile_id, status")
        .single();
      if (error) {
        setFeedback(`Could not record RSVP: ${error.message}`);
      } else if (data) {
        setRsvps((prev) => [...prev, data as EventRsvpRow]);
      }
    }

    setRsvpPendingId(null);
  };

  const upcomingEvents = events.filter(
    (ev) => new Date(ev.event_date).getTime() >= nowMs
  );
  const pastEvents = events
    .filter((ev) => new Date(ev.event_date).getTime() < nowMs)
    .slice()
    .reverse();

  const activeList = tab === "upcoming" ? upcomingEvents : pastEvents;

  const filteredEvents = activeList.filter((ev) => {
    if (typeFilter !== "all" && ev.event_type !== typeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const communityName = unwrapRelation(ev.lineage_nodes)?.name ?? "";
    return (
      ev.title.toLowerCase().includes(q) ||
      (ev.description ?? "").toLowerCase().includes(q) ||
      (ev.location ?? "").toLowerCase().includes(q) ||
      communityName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-700 mb-2">
              Community Gatherings & Festivals
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">
              Iwhuruohna Cultural Calendar
            </h1>
            <p className="mt-2 text-gray-600 max-w-2xl">
              Explore festivals, new yam celebrations, ancestral commemorations,
              and heritage workshops across Ogbaki-Ikwerre.
            </p>
          </div>
          {currentUserId ? (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center justify-center rounded-xl bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 transition-colors shrink-0"
            >
              {showForm ? "Close Form" : "+ Post Cultural Event"}
            </button>
          ) : (
            <Link
              href="/auth"
              className="inline-flex items-center justify-center rounded-xl border border-amber-300 bg-white px-5 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-50 transition-colors shrink-0"
            >
              Sign in to RSVP or Post
            </Link>
          )}
        </div>

        {feedback && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {feedback}
          </div>
        )}

        {showForm && currentUserId && (
          <form
            onSubmit={handleCreateEvent}
            className="mb-10 rounded-2xl border border-amber-200 bg-white p-6 shadow-sm space-y-4"
          >
            <h2 className="text-lg font-bold text-gray-900">
              Add Event to Cultural Calendar
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Event Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Ogbaki New Yam Festival (Iri Ji)"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-amber-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Category
                </label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white focus:border-amber-600 focus:outline-none"
                >
                  {Object.entries(EVENT_TYPE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Date & Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-amber-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Location / Venue
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Town Hall Square or Online"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-amber-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Host Community / Lineage (Optional)
                </label>
                <select
                  value={lineageNodeId}
                  onChange={(e) => setLineageNodeId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white focus:border-amber-600 focus:outline-none"
                >
                  <option value="">All Iwhuruohna / General</option>
                  {nodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.name} ({node.node_type})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Event Details
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Share program highlights, dress expectations, or diaspora participation details..."
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-amber-600 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
              >
                {submitting ? "Publishing..." : "Publish Event"}
              </button>
            </div>
          </form>
        )}

        {/* Controls: Upcoming/Past tabs + Search + Type filter */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8 bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <div className="inline-flex rounded-xl bg-gray-100 p-1">
            <button
              type="button"
              onClick={() => setTab("upcoming")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                tab === "upcoming"
                  ? "bg-white text-amber-800 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Upcoming ({upcomingEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("past")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                tab === "past"
                  ? "bg-white text-amber-800 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Past Archive ({pastEvents.length})
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 flex-1 md:max-w-lg">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search event, venue, community..."
              className="flex-1 rounded-xl border border-gray-300 px-3.5 py-2 text-sm focus:border-amber-600 focus:outline-none"
            />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white focus:border-amber-600 focus:outline-none"
            >
              <option value="all">All Event Types</option>
              {Object.entries(EVENT_TYPE_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-500">
            Loading cultural calendar...
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <p className="text-gray-700 font-semibold mb-1">
              No {tab} cultural events match your filter.
            </p>
            <p className="text-sm text-gray-500">
              Try another event category or post a new community gathering above.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredEvents.map((event) => {
              const dt = new Date(event.event_date);
              const hostNode = unwrapRelation(event.lineage_nodes);
              const author = unwrapRelation(event.profiles);
              const eventRsvps = rsvps.filter((r) => r.event_id === event.id);
              const isGoing = Boolean(
                currentUserId &&
                  eventRsvps.some((r) => r.profile_id === currentUserId)
              );

              return (
                <div
                  key={event.id}
                  className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs flex flex-col sm:flex-row gap-6 items-start"
                >
                  <div className="shrink-0 w-20 rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
                    <div className="text-xs font-bold uppercase text-amber-700">
                      {dt.toLocaleDateString("en-US", { month: "short" })}
                    </div>
                    <div className="text-2xl font-extrabold text-gray-900">
                      {dt.getDate()}
                    </div>
                    <div className="text-xs text-gray-500">
                      {dt.getFullYear()}
                    </div>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        {EVENT_TYPE_LABELS[event.event_type] ?? event.event_type}
                      </span>
                      {hostNode && (
                        <span className="inline-flex items-center rounded-full bg-green-50 border border-green-200 px-2.5 py-0.5 text-xs font-medium text-green-800">
                          {hostNode.name}
                        </span>
                      )}
                      <span className="text-xs text-gray-500">
                        {dt.toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    <h3 className="text-xl font-bold text-gray-900 mb-1">
                      {event.title}
                    </h3>

                    {event.description && (
                      <p className="text-sm text-gray-600 mb-3 leading-relaxed">
                        {event.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-500">
                      <span>Venue: {event.location || "TBD"}</span>
                      {author?.display_name && (
                        <span>Posted by {author.display_name}</span>
                      )}
                      <span className="font-semibold text-gray-700">
                        {eventRsvps.length}{" "}
                        {eventRsvps.length === 1 ? "person" : "people"} attending
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 self-stretch sm:self-center flex items-center">
                    {tab === "upcoming" ? (
                      currentUserId ? (
                        <button
                          type="button"
                          disabled={rsvpPendingId === event.id}
                          onClick={() => handleToggleRsvp(event.id)}
                          className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                            isGoing
                              ? "bg-green-700 text-white hover:bg-green-800"
                              : "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          } disabled:opacity-60`}
                        >
                          {rsvpPendingId === event.id
                            ? "Saving..."
                            : isGoing
                            ? "Going ✓"
                            : "RSVP Going"}
                        </button>
                      ) : (
                        <Link
                          href="/auth"
                          className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                          Sign in to RSVP
                        </Link>
                      )
                    ) : (
                      <span className="rounded-xl bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-600">
                        Concluded
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
