import Link from "next/link";
import CommunityWall from "@/components/community/CommunityWall";

export default function TownSquareFeedPage() {
  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
              Iwhuruohna Town Square
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">
              Community Conversations
            </h1>
            <p className="mt-2 text-gray-600">
              Speak across homeland communities and the diaspora—share greetings,
              cultural questions, announcements, and celebrations.
            </p>
          </div>
          <Link
            href="/connect"
            className="shrink-0 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
          >
            Member Network &rarr;
          </Link>
        </div>

        <CommunityWall heading="All-Iwhuruohna Square" />
      </div>
    </div>
  );
}
