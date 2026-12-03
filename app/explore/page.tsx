import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import KnowledgeMapExplorer from "@/components/lineage/KnowledgeMapExplorer";
import type { LineageNode } from "@/types/database";

async function ExploreContent() {
  await connection();
  const supabase = await createClient();

  // Fetch all lineage nodes from the database
  const { data: nodes, error } = await supabase
    .from("lineage_nodes")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    return (
      <div className="p-24 text-center text-red-600">
        Error loading the Knowledge Map.
      </div>
    );
  }

  const typedNodes = (nodes || []) as LineageNode[];

  return (
    <div className="min-h-screen p-6 md:p-16 bg-gray-50">
      <div className="max-w-5xl mx-auto bg-white p-6 md:p-12 rounded-2xl shadow-sm border border-gray-100">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8 border-b pb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              The Iwhuruohna Knowledge Map
            </h1>
            <p className="text-gray-600 mt-2">
              Travel from Iwhuruohna down through clans, clusters, communities,
              branches, and kitchens.
            </p>
          </div>
          <Link
            href="/roots"
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors text-center flex-shrink-0"
          >
            Find My Roots &rarr;
          </Link>
        </div>

        <KnowledgeMapExplorer nodes={typedNodes} />
      </div>
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen p-24 text-center text-gray-600 bg-gray-50">
          Loading the Knowledge Map...
        </div>
      }
    >
      <ExploreContent />
    </Suspense>
  );
}
