"use client";

import { useState, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import ArtifactThumbnail from "@/components/museum/ArtifactThumbnail";
import type {
  Artifact,
  Business,
  CulturalEvent,
  Exhibition,
  LanguageEntry,
  LineageNode,
  Meeting,
  Organization,
  Person,
  Story,
} from "@/types/database";

type CommunityResult = Pick<LineageNode, "id" | "name" | "slug" | "node_type">;
type PersonResult = Pick<Person, "id" | "full_name">;
type ArtifactResult = Pick<
  Artifact,
  "id" | "title" | "artifact_type" | "file_url" | "external_media_url" | "created_at"
>;
type StoryResult = Pick<Story, "id" | "title" | "story_type" | "speaker_name">;
type LanguageResult = Pick<LanguageEntry, "id" | "word" | "meaning" | "category" | "dialect">;
type OrgResult = Pick<Organization, "id" | "name" | "org_type" | "activity_status">;
type MeetingResult = Pick<Meeting, "id" | "title" | "meeting_date" | "location">;
type EventResult = Pick<CulturalEvent, "id" | "title" | "event_type" | "event_date">;
type ExhibitionResult = Pick<Exhibition, "id" | "title" | "exhibition_type" | "era_span">;
type BusinessResult = Pick<Business, "id" | "name" | "business_type" | "location">;

interface SearchResults {
  communities: CommunityResult[];
  people: PersonResult[];
  artifacts: ArtifactResult[];
  stories: StoryResult[];
  language: LanguageResult[];
  organizations: OrgResult[];
  meetings: MeetingResult[];
  events: EventResult[];
  exhibitions: ExhibitionResult[];
  businesses: BusinessResult[];
}

const EMPTY_RESULTS: SearchResults = {
  communities: [],
  people: [],
  artifacts: [],
  stories: [],
  language: [],
  organizations: [],
  meetings: [],
  events: [],
  exhibitions: [],
  businesses: [],
};

export default function SearchPage() {
  const supabase = useMemo(() => createClient(), []);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setLoading(true);
    setHasSearched(true);
    setSubmittedQuery(trimmed);
    setCategoryFilter("all");

    const term = `%${trimmed}%`;

    try {
      const [
        commRes,
        peopleRes,
        artRes,
        storyRes,
        langRes,
        orgRes,
        meetRes,
        eventRes,
        exRes,
        bizRes,
      ] = await Promise.all([
        supabase
          .from("lineage_nodes")
          .select("id, name, slug, node_type")
          .ilike("name", term)
          .limit(10),
        supabase
          .from("people")
          .select("id, full_name")
          .ilike("full_name", term)
          .limit(10),
        supabase
          .from("artifacts")
          .select("id, title, artifact_type, file_url, external_media_url, created_at")
          .eq("status", "published")
          .ilike("title", term)
          .limit(10),
        supabase
          .from("stories")
          .select("id, title, story_type, speaker_name")
          .or(`title.ilike.${term},speaker_name.ilike.${term},content.ilike.${term}`)
          .limit(8),
        supabase
          .from("language_entries")
          .select("id, word, meaning, category, dialect")
          .or(`word.ilike.${term},meaning.ilike.${term},dialect.ilike.${term}`)
          .limit(10),
        supabase
          .from("organizations")
          .select("id, name, org_type, activity_status")
          .ilike("name", term)
          .limit(8),
        supabase
          .from("meetings")
          .select("id, title, meeting_date, location")
          .or(`title.ilike.${term},location.ilike.${term}`)
          .limit(8),
        supabase
          .from("events")
          .select("id, title, event_type, event_date")
          .ilike("title", term)
          .limit(8),
        supabase
          .from("exhibitions")
          .select("id, title, exhibition_type, era_span")
          .ilike("title", term)
          .limit(6),
        supabase
          .from("businesses")
          .select("id, name, business_type, location")
          .or(`name.ilike.${term},description.ilike.${term},location.ilike.${term}`)
          .limit(8),
      ]);

      setResults({
        communities: (commRes.data as CommunityResult[] | null) ?? [],
        people: (peopleRes.data as PersonResult[] | null) ?? [],
        artifacts: (artRes.data as ArtifactResult[] | null) ?? [],
        stories: (storyRes.data as StoryResult[] | null) ?? [],
        language: (langRes.data as LanguageResult[] | null) ?? [],
        organizations: (orgRes.data as OrgResult[] | null) ?? [],
        meetings: (meetRes.data as MeetingResult[] | null) ?? [],
        events: (eventRes.data as EventResult[] | null) ?? [],
        exhibitions: (exRes.data as ExhibitionResult[] | null) ?? [],
        businesses: (bizRes.data as BusinessResult[] | null) ?? [],
      });
    } catch (error) {
      console.error("Search error:", error);
    } finally {
      setLoading(false);
    }
  };

  const totalCount =
    results.communities.length +
    results.people.length +
    results.artifacts.length +
    results.stories.length +
    results.language.length +
    results.organizations.length +
    results.meetings.length +
    results.events.length +
    results.exhibitions.length +
    results.businesses.length;

  const showSection = (group: string) =>
    categoryFilter === "all" || categoryFilter === group;

  return (
    <div className="min-h-screen bg-[#fcfaf5] py-12 px-4 md:px-12">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-4xl font-bold text-gray-900 mb-3">
            Global Search
          </h1>
          <p className="text-gray-600">
            Search across ancestors, communities, museum media, oral stories,
            Ikwerre language entries, organizations, meetings, events, and
            businesses.
          </p>
        </div>

        <form onSubmit={handleSearch} className="mb-8 relative">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Worlu, Rumu Adiele, Ndewo, New Yam, Eliozu..."
            className="w-full px-6 py-4 text-lg border border-gray-300 rounded-full bg-white shadow-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-black pr-32"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="absolute right-2 top-2 bottom-2 px-6 bg-gray-900 text-white font-medium rounded-full hover:bg-gray-800 transition-colors disabled:opacity-50"
          >
            {loading ? "Searching..." : "Search"}
          </button>
        </form>

        {hasSearched && !loading && (
          <div className="space-y-8">
            {totalCount > 0 && (
              <div className="flex flex-wrap gap-2">
                {[
                  { key: "all", label: `All Results (${totalCount})` },
                  { key: "roots", label: `Communities & People (${results.communities.length + results.people.length})` },
                  { key: "museum", label: `Museum & Exhibitions (${results.artifacts.length + results.exhibitions.length + results.stories.length})` },
                  { key: "language", label: `Language House (${results.language.length})` },
                  { key: "community", label: `Bodies, Meetings & Events (${results.organizations.length + results.meetings.length + results.events.length + results.businesses.length})` },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCategoryFilter(tab.key)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      categoryFilter === tab.key
                        ? "bg-gray-900 border-gray-900 text-white"
                        : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Communities */}
            {showSection("roots") && results.communities.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-gray-900 mb-3 border-b pb-2">
                  Communities &amp; Kitchens
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {results.communities.map((c) => (
                    <Link
                      href={`/explore/${c.slug}`}
                      key={c.id}
                      className="p-4 bg-white rounded-xl border border-gray-200 hover:border-blue-400 transition-all group"
                    >
                      <h3 className="font-bold text-gray-900 group-hover:text-blue-700">
                        {c.name}
                      </h3>
                      <p className="text-xs text-gray-500 uppercase mt-1">
                        {c.node_type.replace(/_/g, " ")}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* People */}
            {showSection("roots") && results.people.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-gray-900 mb-3 border-b pb-2">
                  People &amp; Ancestors
                </h2>
                <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
                  {results.people.map((person) => (
                    <Link
                      href={`/people/${person.id}`}
                      key={person.id}
                      className="p-4 flex items-center gap-3 hover:bg-gray-50 transition-colors"
                    >
                      <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-sm">
                        {person.full_name.charAt(0)}
                      </div>
                      <span className="font-medium text-gray-900">
                        {person.full_name}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Museum Artifacts & Exhibitions */}
            {showSection("museum") &&
              (results.artifacts.length > 0 || results.exhibitions.length > 0) && (
                <section className="space-y-4">
                  <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
                    Living Museum &amp; Exhibitions
                  </h2>
                  {results.exhibitions.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {results.exhibitions.map((ex) => (
                        <Link
                          href={`/exhibitions/${ex.id}`}
                          key={ex.id}
                          className="p-4 bg-amber-50/70 rounded-xl border border-amber-200 hover:border-amber-400"
                        >
                          <span className="text-[10px] font-bold uppercase text-amber-800">
                            {ex.exhibition_type.replace(/_/g, " ")}
                          </span>
                          <h3 className="font-bold text-gray-900 mt-0.5">
                            {ex.title}
                          </h3>
                          {ex.era_span && (
                            <p className="text-xs text-gray-500 mt-1">
                              {ex.era_span}
                            </p>
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.artifacts.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                      {results.artifacts.map((artifact) => (
                        <Link
                          href={`/museum/${artifact.id}`}
                          key={artifact.id}
                          className="bg-white rounded-xl border border-gray-200 overflow-hidden hover:border-blue-400 transition-all group"
                        >
                          <ArtifactThumbnail
                            artifact={artifact}
                            className="h-32 w-full"
                          />
                          <div className="p-3">
                            <h3 className="font-bold text-gray-900 text-sm line-clamp-1">
                              {artifact.title}
                            </h3>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              )}

            {/* Stories */}
            {showSection("museum") && results.stories.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-gray-900 mb-3 border-b pb-2">
                  Oral &amp; Audio Stories
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {results.stories.map((st) => (
                    <Link
                      href={`/stories/${st.id}`}
                      key={st.id}
                      className="p-4 bg-white rounded-xl border border-gray-200 hover:border-blue-400"
                    >
                      <h3 className="font-bold text-gray-900">{st.title}</h3>
                      <p className="text-xs text-gray-500 mt-1">
                        {st.story_type.replace(/_/g, " ")}
                        {st.speaker_name ? ` • Speaker: ${st.speaker_name}` : ""}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Language House */}
            {showSection("language") && results.language.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-gray-900 mb-3 border-b pb-2">
                  Language House
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {results.language.map((entry) => (
                    <Link
                      href="/language"
                      key={entry.id}
                      className="p-4 bg-white rounded-xl border border-gray-200 hover:border-green-400"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-gray-900">{entry.word}</h3>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-100 text-green-800 uppercase font-semibold">
                          {entry.category}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 mt-1">{entry.meaning}</p>
                      {entry.dialect && (
                        <p className="text-xs text-gray-400 mt-1">
                          {entry.dialect} Dialect
                        </p>
                      )}
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Organizations, Meetings, Events & Businesses */}
            {showSection("community") &&
              (results.organizations.length > 0 ||
                results.meetings.length > 0 ||
                results.events.length > 0 ||
                results.businesses.length > 0) && (
                <section className="space-y-4">
                  <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
                    Organizations, Meetings, Events &amp; Businesses
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {results.organizations.map((org) => (
                      <Link
                        href="/organizations"
                        key={`org-${org.id}`}
                        className="p-4 bg-white rounded-xl border border-gray-200 hover:border-blue-400"
                      >
                        <span className="text-[10px] font-bold uppercase text-blue-700">
                          Organization
                        </span>
                        <h3 className="font-bold text-gray-900">{org.name}</h3>
                        <p className="text-xs text-gray-500 mt-0.5 capitalize">
                          {org.activity_status || "active"}
                        </p>
                      </Link>
                    ))}
                    {results.meetings.map((m) => (
                      <Link
                        href={`/meetings/${m.id}`}
                        key={`meet-${m.id}`}
                        className="p-4 bg-white rounded-xl border border-gray-200 hover:border-green-400"
                      >
                        <span className="text-[10px] font-bold uppercase text-green-700">
                          Meeting
                        </span>
                        <h3 className="font-bold text-gray-900">{m.title}</h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                          {new Date(m.meeting_date).toLocaleDateString()} •{" "}
                          {m.location || "TBD"}
                        </p>
                      </Link>
                    ))}
                    {results.events.map((ev) => (
                      <Link
                        href="/events"
                        key={`ev-${ev.id}`}
                        className="p-4 bg-white rounded-xl border border-gray-200 hover:border-amber-400"
                      >
                        <span className="text-[10px] font-bold uppercase text-amber-700">
                          Cultural Event
                        </span>
                        <h3 className="font-bold text-gray-900">{ev.title}</h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                          {new Date(ev.event_date).toLocaleDateString()}
                        </p>
                      </Link>
                    ))}
                    {results.businesses.map((biz) => (
                      <Link
                        href="/marketplace"
                        key={`biz-${biz.id}`}
                        className="p-4 bg-white rounded-xl border border-gray-200 hover:border-orange-400"
                      >
                        <span className="text-[10px] font-bold uppercase text-orange-700">
                          Business
                        </span>
                        <h3 className="font-bold text-gray-900">{biz.name}</h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                          {biz.business_type} • {biz.location}
                        </p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

            {totalCount === 0 && (
              <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
                <p className="text-gray-500 text-lg">
                  No records found for &ldquo;{submittedQuery}&rdquo;.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
