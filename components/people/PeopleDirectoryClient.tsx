"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type { Person } from "@/types/database";

type PersonCardData = Pick<
  Person,
  "id" | "full_name" | "biography" | "gender" | "date_of_death" | "is_living"
>;

export default function PeopleDirectoryClient({
  people,
}: {
  people: PersonCardData[];
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "historical" | "living">("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((person) => {
      const isHistorical =
        person.is_living === false || Boolean(person.date_of_death);
      if (filter === "historical" && !isHistorical) return false;
      if (filter === "living" && isHistorical) return false;
      if (!q) return true;
      return (
        person.full_name.toLowerCase().includes(q) ||
        (person.biography || "").toLowerCase().includes(q)
      );
    });
  }, [people, search, filter]);

  return (
    <div className="space-y-8">
      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-stretch sm:items-center bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search ancestors, leaders, or community members..."
          className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm text-black focus:ring-2 focus:ring-blue-500 outline-none"
        />
        <div className="inline-flex bg-gray-100 p-1 rounded-lg text-xs font-semibold">
          {(
            [
              { id: "all", label: "All" },
              { id: "living", label: "Living" },
              { id: "historical", label: "Historical" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                filter === tab.id
                  ? "bg-white text-gray-900 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
          <p className="text-gray-500">
            No matching people found in the archive.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((person) => (
            <Link
              href={`/people/${person.id}`}
              key={person.id}
              className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm hover:shadow-md hover:border-blue-300 transition-all group flex flex-col"
            >
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-xl flex-shrink-0">
                  {person.full_name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <h2 className="text-xl font-bold text-gray-900 group-hover:text-blue-700 line-clamp-1">
                    {person.full_name}
                  </h2>
                  <div className="flex items-center gap-2 text-xs text-gray-500 capitalize">
                    {person.gender && <span>{person.gender}</span>}
                    {(person.is_living === false || person.date_of_death) && (
                      <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded">
                        Historical
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <p className="text-sm text-gray-600 line-clamp-3 flex-grow">
                {person.biography || "No biography recorded yet."}
              </p>
              <div className="mt-4 pt-4 border-t border-gray-100 text-sm font-medium text-blue-600">
                View Profile &rarr;
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
