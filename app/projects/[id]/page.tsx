import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { checkIsReviewer } from "@/lib/auth/roles";
import ProjectDetailClient from "@/components/projects/ProjectDetailClient";
import {
  unwrapRelation,
  type Contribution,
  type Project,
  type ProjectUpdate,
} from "@/types/database";

async function ProjectDetailContent({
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
    { data: project, error },
    { data: updates },
    { data: contributions },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("projects")
      .select("*, organizations(name, lineage_nodes(name, slug))")
      .eq("id", id)
      .single(),
    supabase
      .from("project_updates")
      .select("*, profiles(display_name)")
      .eq("project_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("contributions")
      .select("*, profiles(display_name)")
      .eq("project_id", id)
      .order("created_at", { ascending: false }),
  ]);

  if (error || !project) {
    notFound();
  }

  const typedProject = project as Project;
  const org = unwrapRelation(typedProject.organizations);
  const node = unwrapRelation(org?.lineage_nodes);
  const isReviewer = user ? await checkIsReviewer(supabase, user.id) : false;

  const target = typedProject.target_amount ?? 0;
  const collected = typedProject.collected_amount ?? 0;
  const percentFunded =
    target > 0 ? Math.min(100, Math.round((collected / target) * 100)) : 0;

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <div className="bg-gray-900 text-white py-14 px-6 mb-10">
        <div className="max-w-5xl mx-auto space-y-4">
          <Link
            href="/projects"
            className="text-gray-400 hover:text-white text-sm font-medium inline-block"
          >
            &larr; BACK TO COMMUNITY PROJECTS
          </Link>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="px-2.5 py-1 bg-orange-900/60 border border-orange-700 text-orange-200 rounded-full font-semibold uppercase">
              {(
                typedProject.project_category || "community_development"
              ).replace(/_/g, " ")}
            </span>
            <span className="px-2.5 py-1 bg-gray-800 border border-gray-700 text-gray-300 rounded-full font-semibold uppercase">
              {typedProject.status || "active"}
            </span>
            {org?.name && <span className="text-gray-300">{org.name}</span>}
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
            {typedProject.title}
          </h1>
          <p className="text-gray-300 max-w-3xl whitespace-pre-wrap">
            {typedProject.description}
          </p>

          {target > 0 && (
            <div className="max-w-md pt-4 space-y-2">
              <div className="flex justify-between text-sm">
                <span>₦{collected.toLocaleString()} raised</span>
                <span className="font-bold">
                  Target: ₦{target.toLocaleString()} ({percentFunded}%)
                </span>
              </div>
              <div className="w-full bg-gray-700 rounded-full h-2.5">
                <div
                  className="bg-green-500 h-2.5 rounded-full"
                  style={{ width: `${percentFunded}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6">
        <ProjectDetailClient
          projectId={typedProject.id}
          organizationId={typedProject.organization_id}
          projectTitle={typedProject.title}
          collectedAmount={collected}
          userId={user?.id ?? null}
          isReviewer={isReviewer}
          initialUpdates={(updates || []) as ProjectUpdate[]}
          initialContributions={(contributions || []) as Contribution[]}
        />
      </div>
    </div>
  );
}

export default function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading project...
        </div>
      }
    >
      <ProjectDetailContent params={params} />
    </Suspense>
  );
}
