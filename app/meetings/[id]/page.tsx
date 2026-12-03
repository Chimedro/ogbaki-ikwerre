import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { checkIsReviewer } from "@/lib/auth/roles";
import MeetingDetailClient from "@/components/meetings/MeetingDetailClient";
import MeetingLiveRoom from "@/components/meetings/MeetingLiveRoom";
import {
  unwrapRelation,
  type LineageNode,
  type Meeting,
  type MeetingAgenda,
  type MeetingAttendee,
  type MeetingDecision,
  type MeetingMinute,
  type MeetingStream,
  type Project,
} from "@/types/database";

async function MeetingDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: meeting, error },
    { data: agendas },
    { data: attendees },
    { data: minutes },
    { data: decisions },
    { data: nodes },
    { data: projects },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("meetings")
      .select("*, organizations(name, lineage_nodes(name, slug))")
      .eq("id", id)
      .single(),
    supabase
      .from("meeting_agendas")
      .select("*")
      .eq("meeting_id", id)
      .order("position", { ascending: true }),
    supabase
      .from("meeting_attendees")
      .select("*, profiles(display_name), lineage_nodes(name)")
      .eq("meeting_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("meeting_minutes")
      .select("*, profiles(display_name)")
      .eq("meeting_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("meeting_decisions")
      .select("*, projects(id, title)")
      .eq("meeting_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("lineage_nodes").select("id, name").order("name"),
    supabase.from("projects").select("id, title").order("created_at", { ascending: false }),
  ]);

  if (error || !meeting) {
    notFound();
  }

  const typedMeeting = meeting as Meeting;
  const org = unwrapRelation(typedMeeting.organizations);
  const node = unwrapRelation(org?.lineage_nodes);
  const familyName = node?.name || org?.name || "this family";
  const isReviewer = user ? await checkIsReviewer(supabase, user.id) : false;

  let v9Ready = true;
  let canAccessStream = false;
  let canHostStream = false;
  let initialStream: MeetingStream | null = null;

  if (user) {
    const [accessRes, hostRes, streamRes] = await Promise.all([
      supabase.rpc("can_access_family_meeting", {
        target_meeting_id: typedMeeting.id,
        uid: user.id,
      }),
      supabase.rpc("can_host_family_meeting", {
        target_meeting_id: typedMeeting.id,
        uid: user.id,
      }),
      supabase
        .from("meeting_streams")
        .select("*")
        .eq("meeting_id", typedMeeting.id)
        .maybeSingle(),
    ]);

    if (accessRes.error || hostRes.error || streamRes.error) {
      v9Ready = false;
    } else {
      canAccessStream = Boolean(accessRes.data);
      canHostStream = Boolean(hostRes.data);
      initialStream = canAccessStream
        ? ((streamRes.data as MeetingStream | null) ?? null)
        : null;
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <div className="bg-gray-900 text-white py-14 px-6 mb-10">
        <div className="max-w-6xl mx-auto space-y-4">
          <Link
            href="/meetings"
            className="text-gray-400 hover:text-white text-sm font-medium inline-block"
          >
            &larr; BACK TO MEETING HALL
          </Link>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="px-2.5 py-1 bg-blue-900/60 border border-blue-700 text-blue-200 rounded-full font-semibold uppercase">
              {(typedMeeting.meeting_type || "general_meeting").replace(
                /_/g,
                " ",
              )}
            </span>
            <span className="px-2.5 py-1 bg-gray-800 border border-gray-700 text-gray-300 rounded-full font-semibold uppercase">
              {typedMeeting.status || "scheduled"}
            </span>
            {org?.name && (
              <span className="text-gray-300 font-medium">{org.name}</span>
            )}
            {node?.slug && (
              <Link
                href={`/explore/${node.slug}`}
                className="text-blue-300 hover:underline"
              >
                📍 {node.name}
              </Link>
            )}
          </div>

          <h1 className="text-3xl md:text-4xl font-bold">
            {typedMeeting.title}
          </h1>

          {typedMeeting.description && (
            <p className="text-gray-300 max-w-2xl">{typedMeeting.description}</p>
          )}

          <div className="flex flex-wrap gap-6 text-sm text-gray-300 pt-2">
            <span>
              📅 {new Date(typedMeeting.meeting_date).toLocaleString()}
            </span>
            {typedMeeting.location && <span>🏛️ {typedMeeting.location}</span>}
            {typedMeeting.host_name && (
              <span>🤝 Hosted by {typedMeeting.host_name}</span>
            )}
            {typedMeeting.chairperson_name && (
              <span>🪑 Chair: {typedMeeting.chairperson_name}</span>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6">
        <MeetingLiveRoom
          meetingId={typedMeeting.id}
          familyName={familyName}
          userId={user?.id ?? null}
          canAccessStream={canAccessStream}
          canHostStream={canHostStream}
          initialStream={initialStream}
          v9Ready={v9Ready}
        />

        <MeetingDetailClient
          meetingId={typedMeeting.id}
          currentStatus={typedMeeting.status || "scheduled"}
          userId={user?.id ?? null}
          isReviewer={isReviewer}
          initialAgendas={(agendas || []) as MeetingAgenda[]}
          initialAttendees={(attendees || []) as MeetingAttendee[]}
          initialMinutes={(minutes || []) as MeetingMinute[]}
          initialDecisions={(decisions || []) as MeetingDecision[]}
          nodes={(nodes || []) as Pick<LineageNode, "id" | "name">[]}
          projects={(projects || []) as Pick<Project, "id" | "title">[]}
        />
      </div>
    </div>
  );
}

export default function MeetingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading meeting room...
        </div>
      }
    >
      <MeetingDetailContent params={params} />
    </Suspense>
  );
}
