import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import LanguageAudioPlayer from "@/components/language/LanguageAudioPlayer";
import SuggestCorrectionBox from "@/components/archive/SuggestCorrectionBox";
import { unwrapRelation } from "@/types/database";

async function StoryDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();

  const { data: story, error } = await supabase
    .from("stories")
    .select(
      "id, title, story_type, content, audio_url, speaker_name, language_spoken, recorded_year, translation, created_at, profiles(display_name), lineage_nodes(name, slug, node_type)"
    )
    .eq("id", id)
    .single();

  if (error || !story) {
    notFound();
  }

  const node = unwrapRelation(story.lineage_nodes);
  const author = unwrapRelation(story.profiles);

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link
          href="/stories"
          className="text-sm font-medium text-blue-600 hover:underline inline-block"
        >
          &larr; Back to Oral Histories &amp; Audio Stories
        </Link>

        <article className="bg-white p-8 md:p-10 rounded-2xl border border-gray-200 shadow-sm space-y-6">
          <div className="space-y-3 border-b border-gray-100 pb-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-bold uppercase tracking-wider">
                {story.story_type.replace(/_/g, " ")}
              </span>
              {story.language_spoken && (
                <span className="inline-block px-3 py-1 bg-amber-50 border border-amber-200 text-amber-800 rounded-full text-xs font-semibold">
                  Language: {story.language_spoken}
                </span>
              )}
              {story.recorded_year && (
                <span className="inline-block px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">
                  Recorded: {story.recorded_year}
                </span>
              )}
            </div>

            <h1 className="text-3xl md:text-4xl font-bold text-gray-900">
              {story.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-sm text-gray-500">
              {story.speaker_name && (
                <span>
                  Speaker:{" "}
                  <strong className="text-gray-800">{story.speaker_name}</strong>
                </span>
              )}
              <span>
                Preserved by{" "}
                <strong className="text-gray-800">
                  {author?.display_name || "Community Member"}
                </strong>
              </span>
              <span>•</span>
              <span>{new Date(story.created_at).toLocaleDateString()}</span>
              {node?.name && node?.slug && (
                <>
                  <span>•</span>
                  <Link
                    href={`/explore/${node.slug}`}
                    className="text-blue-600 font-medium hover:underline"
                  >
                    📍 {node.name}
                  </Link>
                </>
              )}
            </div>
          </div>

          {story.audio_url && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                Oral Audio Recording
              </p>
              <LanguageAudioPlayer src={story.audio_url} />
            </div>
          )}

          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Narrative / Transcript
            </h2>
            <div className="prose prose-lg max-w-none text-gray-800 whitespace-pre-wrap leading-relaxed">
              {story.content}
            </div>
          </div>

          {story.translation && (
            <div className="rounded-xl bg-gray-50 border border-gray-200 p-5 space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-600">
                English Translation
              </h2>
              <p className="text-gray-700 whitespace-pre-wrap leading-relaxed">
                {story.translation}
              </p>
            </div>
          )}
        </article>

        <SuggestCorrectionBox
          recordType="story"
          recordId={story.id}
          recordTitle={story.title}
        />
      </div>
    </div>
  );
}

export default function StoryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading story...
        </div>
      }
    >
      <StoryDetailContent params={params} />
    </Suspense>
  );
}
