import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import MuseumGalleryClient from "@/components/archive/MuseumGalleryClient";
import type { Artifact } from "@/types/database";

async function MuseumContent() {
  await connection();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: artifacts, error }, pendingRes] = await Promise.all([
    supabase
      .from("artifacts")
      .select(
        `
      id,
      title,
      description,
      artifact_type,
      file_url,
      external_media_url,
      era_label,
      location_label,
      rights_holder,
      visibility,
      lineage_node_id,
      submitted_by,
      status,
      created_at,
      lineage_nodes ( name, node_type )
    `,
      )
      .eq("status", "published")
      .order("created_at", { ascending: false }),
    user
      ? supabase
          .from("artifacts")
          .select("id", { count: "exact", head: true })
          .eq("submitted_by", user.id)
          .eq("status", "pending")
      : Promise.resolve({ count: 0 }),
  ]);

  const myPendingCount = pendingRes.count ?? 0;

  if (error) {
    return (
      <div className="p-24 text-center text-red-600">
        Error loading the museum archive.
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Header Section */}
      <div className="bg-gray-900 text-white py-16 px-8 md:px-24 mb-12">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <h1 className="text-4xl font-bold">
              The Living Museum &amp; History Archive
            </h1>
            <p className="text-gray-300 mt-2 text-lg">
              The visual history of the Iwhuruohna people, preserved by the
              community.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/museum/map"
              className="px-4 py-2 text-white border border-gray-600 rounded-md hover:bg-gray-800 transition-colors text-sm"
            >
              Cultural Map
            </Link>
            <Link
              href="/exhibitions"
              className="px-4 py-2 text-white border border-gray-600 rounded-md hover:bg-gray-800 transition-colors text-sm"
            >
              Exhibitions
            </Link>
            <Link
              href="/timeline"
              className="px-4 py-2 text-white border border-gray-600 rounded-md hover:bg-gray-800 transition-colors text-sm"
            >
              Timeline
            </Link>
            <Link
              href="/stories"
              className="px-4 py-2 text-white border border-gray-600 rounded-md hover:bg-gray-800 transition-colors text-sm"
            >
              Audio &amp; Stories
            </Link>
            <Link
              href="/museum/upload?type=video"
              className="px-4 py-2 text-gray-950 bg-amber-400 rounded-md hover:bg-amber-300 transition-colors font-semibold text-sm"
            >
              ▶ Upload Video
            </Link>
            <Link
              href="/museum/upload"
              className="px-4 py-2 text-gray-900 bg-white rounded-md hover:bg-gray-100 transition-colors font-medium text-sm"
            >
              + Add Photo / Media
            </Link>
          </div>
        </div>
      </div>

      {/* Gallery Grid with Filters */}
      <div className="max-w-6xl mx-auto px-8 space-y-6">
        {myPendingCount > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              You have <strong>{myPendingCount}</strong> archive submission
              {myPendingCount === 1 ? "" : "s"} awaiting curator review before
              appearing here.
            </span>
            <Link
              href="/profile"
              className="font-semibold text-amber-800 underline"
            >
              View in My Ogbaki &rarr;
            </Link>
          </div>
        )}
        <MuseumGalleryClient artifacts={(artifacts || []) as Artifact[]} />
      </div>
    </div>
  );
}

export default function MuseumPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading Living Museum...
        </div>
      }
    >
      <MuseumContent />
    </Suspense>
  );
}
