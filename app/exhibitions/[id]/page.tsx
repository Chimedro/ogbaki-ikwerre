import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ExhibitionDetailClient from "@/components/museum/ExhibitionDetailClient";
import { unwrapRelation, type ExhibitionItem } from "@/types/database";

async function ExhibitionDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: exhibition, error }, { data: itemData }] = await Promise.all([
    supabase
      .from("exhibitions")
      .select("*, lineage_nodes(name, slug), profiles(display_name)")
      .eq("id", id)
      .single(),
    supabase
      .from("exhibition_items")
      .select("*, artifacts(*), stories(*)")
      .eq("exhibition_id", id)
      .order("position", { ascending: true }),
  ]);

  if (error || !exhibition) {
    notFound();
  }

  const node = unwrapRelation(exhibition.lineage_nodes);
  const curator = unwrapRelation(exhibition.profiles);

  return (
    <div className="min-h-screen bg-[#fcfaf5] pb-20">
      <div className="bg-gray-950 text-white py-14 px-6">
        <div className="max-w-5xl mx-auto space-y-4">
          <Link
            href="/exhibitions"
            className="text-sm text-amber-300 hover:underline inline-block"
          >
            &larr; Back to Exhibitions &amp; Collections
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-amber-500 text-gray-950 text-xs font-bold uppercase tracking-wider">
              {exhibition.exhibition_type === "digital_collection"
                ? "Digital Collection"
                : "Virtual Exhibition"}
            </span>
            {exhibition.era_span && (
              <span className="px-3 py-1 rounded-full bg-white/10 text-gray-200 text-xs font-medium">
                {exhibition.era_span}
              </span>
            )}
            {node?.name && node?.slug && (
              <Link
                href={`/explore/${node.slug}`}
                className="px-3 py-1 rounded-full bg-blue-600/30 border border-blue-400/30 text-blue-200 text-xs font-medium hover:bg-blue-600/50"
              >
                📍 {node.name}
              </Link>
            )}
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold">
            {exhibition.title}
          </h1>
          {exhibition.subtitle && (
            <p className="text-lg text-amber-200 font-medium">
              {exhibition.subtitle}
            </p>
          )}
          <p className="text-gray-300 max-w-3xl leading-relaxed">
            {exhibition.description}
          </p>
          {curator?.display_name && (
            <p className="text-xs text-gray-400">
              Curated by {curator.display_name}
            </p>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 -mt-6">
        <ExhibitionDetailClient
          exhibitionId={exhibition.id}
          initialItems={(itemData as ExhibitionItem[] | null) ?? []}
        />
      </div>
    </div>
  );
}

export default function ExhibitionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#fcfaf5] flex items-center justify-center text-gray-500">
          Loading exhibition...
        </div>
      }
    >
      <ExhibitionDetailContent params={params} />
    </Suspense>
  );
}
