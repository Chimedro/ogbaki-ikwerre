"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  unwrapRelation,
  type LineageNode,
  type MeetingAgenda,
  type MeetingAttendee,
  type MeetingDecision,
  type MeetingMinute,
  type Project,
} from "@/types/database";

interface MeetingDetailClientProps {
  meetingId: string;
  currentStatus: string;
  userId: string | null;
  isReviewer: boolean;
  initialAgendas: MeetingAgenda[];
  initialAttendees: MeetingAttendee[];
  initialMinutes: MeetingMinute[];
  initialDecisions: MeetingDecision[];
  nodes: Pick<LineageNode, "id" | "name">[];
  projects: Pick<Project, "id" | "title">[];
}

export default function MeetingDetailClient({
  meetingId,
  currentStatus,
  userId,
  isReviewer,
  initialAgendas,
  initialAttendees,
  initialMinutes,
  initialDecisions,
  nodes,
  projects,
}: MeetingDetailClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(currentStatus);
  const [attendanceType, setAttendanceType] = useState<
    "member" | "representative"
  >("member");
  const [repNodeId, setRepNodeId] = useState("");
  const [agendaTitle, setAgendaTitle] = useState("");
  const [agendaDesc, setAgendaDesc] = useState("");
  const [minutesText, setMinutesText] = useState("");
  const [decisionTitle, setDecisionTitle] = useState("");
  const [decisionBody, setDecisionBody] = useState("");
  const [linkedProjectId, setLinkedProjectId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const myRsvp = userId
    ? initialAttendees.find((a) => a.profile_id === userId)
    : undefined;

  const handleRsvp = async () => {
    if (!userId) {
      setMessage("Please log in to confirm attendance.");
      return;
    }
    setBusy(true);
    setMessage("");
    const supabase = createClient();

    if (myRsvp) {
      const { error } = await supabase
        .from("meeting_attendees")
        .delete()
        .eq("id", myRsvp.id);
      if (error) setMessage("Error: " + error.message);
      else setMessage("RSVP cancelled.");
    } else {
      const { data: myPerson } = await supabase
        .from("people")
        .select("id")
        .eq("profile_id", userId)
        .maybeSingle();

      const { error } = await supabase.from("meeting_attendees").insert({
        meeting_id: meetingId,
        profile_id: userId,
        person_id: myPerson?.id ?? null,
        attendance_type: attendanceType,
        represented_node_id:
          attendanceType === "representative" && repNodeId ? repNodeId : null,
        rsvp_status: "attending",
      });
      if (error) setMessage("Error: " + error.message);
      else setMessage("Attendance confirmed!");
    }
    setBusy(false);
    router.refresh();
  };

  const handleAddAgenda = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !agendaTitle.trim()) return;
    setBusy(true);
    setMessage("");
    const supabase = createClient();

    const { error } = await supabase.from("meeting_agendas").insert({
      meeting_id: meetingId,
      title: agendaTitle.trim(),
      description: agendaDesc.trim() || null,
      position: initialAgendas.length + 1,
      created_by: userId,
    });
    setBusy(false);
    if (error) {
      setMessage("Error adding agenda item: " + error.message);
      return;
    }
    setAgendaTitle("");
    setAgendaDesc("");
    router.refresh();
  };

  const handleAddMinutes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !minutesText.trim()) return;
    setBusy(true);
    setMessage("");
    const supabase = createClient();

    const { error } = await supabase.from("meeting_minutes").insert({
      meeting_id: meetingId,
      summary: minutesText.trim(),
      recorded_by: userId,
    });
    setBusy(false);
    if (error) {
      setMessage("Error saving minutes: " + error.message);
      return;
    }
    setMinutesText("");
    router.refresh();
  };

  const handleAddDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !decisionTitle.trim() || !decisionBody.trim()) return;
    setBusy(true);
    setMessage("");
    const supabase = createClient();

    const { error } = await supabase.from("meeting_decisions").insert({
      meeting_id: meetingId,
      title: decisionTitle.trim(),
      decision: decisionBody.trim(),
      linked_project_id: linkedProjectId || null,
      created_by: userId,
    });
    setBusy(false);
    if (error) {
      setMessage("Error recording decision: " + error.message);
      return;
    }
    setDecisionTitle("");
    setDecisionBody("");
    setLinkedProjectId("");
    router.refresh();
  };

  const handleStatusChange = async (nextStatus: string) => {
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("meetings")
      .update({ status: nextStatus })
      .eq("id", meetingId);
    setBusy(false);
    if (error) {
      setMessage("Error updating status: " + error.message);
      return;
    }
    setStatus(nextStatus);
    router.refresh();
  };

  return (
    <div className="space-y-8">
      {message && (
        <div
          className={`p-3 rounded-lg text-sm font-medium ${
            message.includes("Error")
              ? "bg-red-50 text-red-700"
              : "bg-blue-50 text-blue-800"
          }`}
        >
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Agenda, Minutes, Decisions */}
        <div className="lg:col-span-2 space-y-8">
          {/* Agenda */}
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-gray-900 border-b pb-2">
              Meeting Agenda
            </h2>
            {initialAgendas.length === 0 ? (
              <p className="text-sm text-gray-500 italic">
                No agenda items added yet.
              </p>
            ) : (
              <ol className="space-y-3 list-decimal list-inside">
                {initialAgendas.map((item) => (
                  <li
                    key={item.id}
                    className="p-3 bg-gray-50 rounded-lg border border-gray-100"
                  >
                    <span className="font-semibold text-gray-900">
                      {item.title}
                    </span>
                    {item.description && (
                      <p className="text-xs text-gray-600 mt-1 pl-5">
                        {item.description}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}

            {isReviewer && (
              <form
                onSubmit={handleAddAgenda}
                className="pt-4 border-t border-gray-100 space-y-3"
              >
                <p className="text-xs font-bold uppercase text-gray-500">
                  Add Agenda Item
                </p>
                <input
                  type="text"
                  value={agendaTitle}
                  onChange={(e) => setAgendaTitle(e.target.value)}
                  placeholder="Agenda topic (e.g., Ancestor Photo Collection)"
                  className="w-full px-3 py-2 border rounded-md text-sm text-black"
                  required
                />
                <input
                  type="text"
                  value={agendaDesc}
                  onChange={(e) => setAgendaDesc(e.target.value)}
                  placeholder="Optional details..."
                  className="w-full px-3 py-2 border rounded-md text-sm text-black"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-gray-900 text-white text-xs font-semibold rounded-md hover:bg-gray-800 disabled:opacity-50"
                >
                  Add to Agenda
                </button>
              </form>
            )}
          </section>

          {/* Decisions */}
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-gray-900 border-b pb-2">
              Recorded Decisions
            </h2>
            {initialDecisions.length === 0 ? (
              <p className="text-sm text-gray-500 italic">
                No decisions recorded yet.
              </p>
            ) : (
              <div className="space-y-3">
                {initialDecisions.map((dec) => {
                  const proj = unwrapRelation(dec.projects);
                  return (
                    <div
                      key={dec.id}
                      className="p-4 bg-green-50/50 border border-green-100 rounded-lg space-y-1.5"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <h3 className="font-bold text-gray-900 text-sm">
                          {dec.title}
                        </h3>
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-green-100 text-green-800">
                          {dec.status}
                        </span>
                      </div>
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">
                        {dec.decision}
                      </p>
                      {proj && (
                        <Link
                          href={`/projects/${proj.id}`}
                          className="text-xs font-semibold text-blue-600 hover:underline inline-block pt-1"
                        >
                          Linked Project: {proj.title} &rarr;
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {isReviewer && (
              <form
                onSubmit={handleAddDecision}
                className="pt-4 border-t border-gray-100 space-y-3"
              >
                <p className="text-xs font-bold uppercase text-gray-500">
                  Record a Meeting Decision
                </p>
                <input
                  type="text"
                  value={decisionTitle}
                  onChange={(e) => setDecisionTitle(e.target.value)}
                  placeholder="Decision title (e.g., Launch Preserve Our Fathers)"
                  className="w-full px-3 py-2 border rounded-md text-sm text-black"
                  required
                />
                <textarea
                  value={decisionBody}
                  onChange={(e) => setDecisionBody(e.target.value)}
                  rows={2}
                  placeholder="What was agreed upon?"
                  className="w-full px-3 py-2 border rounded-md text-sm text-black"
                  required
                />
                <select
                  value={linkedProjectId}
                  onChange={(e) => setLinkedProjectId(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md text-sm text-black bg-white"
                >
                  <option value="">Link to a Community Project (Optional)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-green-700 text-white text-xs font-semibold rounded-md hover:bg-green-800 disabled:opacity-50"
                >
                  Save Decision
                </button>
              </form>
            )}
          </section>

          {/* Minutes */}
          <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-gray-900 border-b pb-2">
              Meeting Minutes
            </h2>
            {initialMinutes.length === 0 ? (
              <p className="text-sm text-gray-500 italic">
                No minutes have been recorded yet.
              </p>
            ) : (
              <div className="space-y-4">
                {initialMinutes.map((min) => {
                  const recorder = unwrapRelation(min.profiles);
                  return (
                    <div
                      key={min.id}
                      className="p-4 bg-gray-50 rounded-lg border border-gray-100 space-y-2"
                    >
                      <p className="text-sm text-gray-800 whitespace-pre-wrap">
                        {min.summary}
                      </p>
                      <p className="text-xs text-gray-400">
                        Recorded by{" "}
                        {recorder?.display_name || "Secretary / Admin"} •{" "}
                        {new Date(min.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {isReviewer && (
              <form
                onSubmit={handleAddMinutes}
                className="pt-4 border-t border-gray-100 space-y-3"
              >
                <p className="text-xs font-bold uppercase text-gray-500">
                  Record Official Minutes
                </p>
                <textarea
                  value={minutesText}
                  onChange={(e) => setMinutesText(e.target.value)}
                  rows={4}
                  placeholder="Write the summary and proceedings of this meeting..."
                  className="w-full px-3 py-2 border rounded-md text-sm text-black"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-gray-900 text-white text-xs font-semibold rounded-md hover:bg-gray-800 disabled:opacity-50"
                >
                  Save Minutes
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Right: Attendance, Representatives, Admin Status */}
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
              Participation &amp; Representation
            </h2>

            {!userId ? (
              <Link
                href="/auth"
                className="block w-full text-center py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700"
              >
                Sign In to RSVP
              </Link>
            ) : myRsvp ? (
              <div className="space-y-3">
                <div className="p-3 bg-green-50 border border-green-100 rounded-lg text-xs text-green-900">
                  ✓ You are marked as{" "}
                  <span className="font-bold">{myRsvp.attendance_type}</span>.
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRsvp}
                  className="w-full py-2 border border-red-200 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50"
                >
                  Cancel Attendance
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <select
                  value={attendanceType}
                  onChange={(e) =>
                    setAttendanceType(
                      e.target.value as "member" | "representative",
                    )
                  }
                  className="w-full px-3 py-2 border rounded-md text-xs text-black bg-white"
                >
                  <option value="member">Attending as Member</option>
                  <option value="representative">
                    Attending as Representative / Chief
                  </option>
                </select>

                {attendanceType === "representative" && (
                  <select
                    value={repNodeId}
                    onChange={(e) => setRepNodeId(e.target.value)}
                    className="w-full px-3 py-2 border rounded-md text-xs text-black bg-white"
                  >
                    <option value="">Representing branch (optional)...</option>
                    {nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRsvp}
                  className="w-full py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  Confirm Attendance
                </button>
              </div>
            )}

            <div className="pt-3 border-t border-gray-100 space-y-2">
              <p className="text-xs font-bold uppercase text-gray-500">
                Registered Attendees ({initialAttendees.length})
              </p>
              {initialAttendees.length === 0 ? (
                <p className="text-xs text-gray-400 italic">No RSVPs yet.</p>
              ) : (
                <ul className="space-y-2 max-h-60 overflow-y-auto">
                  {initialAttendees.map((att) => {
                    const person = unwrapRelation(att.profiles);
                    const repNode = unwrapRelation(att.lineage_nodes);
                    return (
                      <li
                        key={att.id}
                        className="text-xs flex items-center justify-between gap-2 py-1"
                      >
                        <span className="font-medium text-gray-900">
                          {person?.display_name || "Community Member"}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                          {att.attendance_type === "representative"
                            ? repNode?.name
                              ? `Rep: ${repNode.name}`
                              : "Representative"
                            : "Member"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {isReviewer && (
            <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-3">
              <p className="text-xs font-bold uppercase text-gray-500">
                Meeting Status ({status})
              </p>
              <div className="flex gap-2">
                {(["scheduled", "completed", "cancelled"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={busy || status === s}
                    onClick={() => handleStatusChange(s)}
                    className={`flex-1 py-1.5 rounded text-xs font-semibold capitalize ${
                      status === s
                        ? "bg-gray-900 text-white"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
