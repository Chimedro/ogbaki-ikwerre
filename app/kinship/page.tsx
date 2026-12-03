"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import {
  unwrapRelation,
  type Person,
  type PersonRelationship,
} from "@/types/database";

type PersonOption = Pick<Person, "id" | "full_name">;

export default function KinshipBuilderPage() {
  const [people, setPeople] = useState<PersonOption[]>([]);
  const [relationships, setRelationships] = useState<PersonRelationship[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(true);

  // Form State
  const [basePersonId, setBasePersonId] = useState("");
  const [relativeName, setRelativeName] = useState("");
  const [relationshipType, setRelationshipType] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const fetchFamilyNetwork = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return {
        isAuthenticated: false,
        people: null as PersonOption[] | null,
        relationships: null as PersonRelationship[] | null,
      };
    }

    const [{ data: peopleData }, { data: relData }] = await Promise.all([
      supabase
        .from("people")
        .select("id, full_name")
        .eq("created_by", user.id)
        .order("full_name", { ascending: true }),
      supabase
        .from("person_relationships")
        .select(
          `
          id,
          person_id,
          related_person_id,
          relationship_type,
          person:people!person_relationships_person_id_fkey ( id, full_name ),
          relative:people!person_relationships_related_person_id_fkey ( id, full_name )
        `,
        )
        .eq("created_by", user.id),
    ]);

    return {
      isAuthenticated: true,
      people: (peopleData as PersonOption[] | null) ?? null,
      relationships: (relData as PersonRelationship[] | null) ?? null,
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchFamilyNetwork().then((data) => {
      if (cancelled) return;
      setIsAuthenticated(data.isAuthenticated);
      if (data.people) setPeople(data.people);
      if (data.relationships) setRelationships(data.relationships);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchFamilyNetwork]);

  const handleAddRelative = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("Adding to the family web...");

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Authentication required.");

      // 1. Create the new person
      const { data: newPerson, error: personError } = await supabase
        .from("people")
        .insert({
          full_name: relativeName.trim(),
          created_by: user.id,
        })
        .select("id")
        .single();

      if (personError) throw personError;

      // 2. Link them to the existing person
      const { error: relError } = await supabase
        .from("person_relationships")
        .insert({
          person_id: basePersonId,
          related_person_id: newPerson.id,
          relationship_type: relationshipType,
          created_by: user.id,
        });

      if (relError) throw relError;

      setMessage(`Success! ${relativeName} added to the kinship network.`);
      setRelativeName("");
      setRelationshipType("");
      const data = await fetchFamilyNetwork();
      setIsAuthenticated(data.isAuthenticated);
      if (data.people) setPeople(data.people);
      if (data.relationships) setRelationships(data.relationships);
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : "An unexpected error occurred.";
      setMessage("Error: " + errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center py-12 px-4 bg-gray-50">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Left Side: Add Relative Form */}
        <div className="p-8 bg-white rounded-xl shadow-sm border border-gray-100 h-fit">
          <div className="flex justify-between items-center mb-6">
            <h1 className="text-2xl font-bold text-gray-900">
              Kinship Builder
            </h1>
            <Link
              href="/"
              className="text-sm font-medium text-blue-600 hover:underline"
            >
              Home
            </Link>
          </div>

          <p className="text-gray-600 text-sm mb-6">
            Map out your family (Umna). Select an existing person and add their
            relatives.
          </p>

          {!isAuthenticated ? (
            <div className="p-4 bg-blue-50 border border-blue-100 rounded-lg text-sm text-blue-900">
              Please{" "}
              <Link href="/auth" className="font-semibold underline">
                log in
              </Link>{" "}
              to build and view your kinship network.
            </div>
          ) : (
            <form onSubmit={handleAddRelative} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Select Existing Person
                </label>
                <select
                  value={basePersonId}
                  onChange={(e) => setBasePersonId(e.target.value)}
                  className="w-full px-4 py-2 mt-1 border rounded-md text-black"
                  required
                >
                  <option value="" disabled>
                    Choose someone...
                  </option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
                {people.length === 0 && (
                  <p className="text-xs text-gray-500 mt-1">
                    No people found yet.{" "}
                    <Link href="/roots" className="text-blue-600 underline">
                      Establish your roots first
                    </Link>
                    .
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  Their Relationship To The New Person is...
                </label>
                <select
                  value={relationshipType}
                  onChange={(e) => setRelationshipType(e.target.value)}
                  className="w-full px-4 py-2 mt-1 border rounded-md text-black"
                  required
                >
                  <option value="" disabled>
                    Select relationship...
                  </option>
                  <option value="father">
                    Father (The new person is their Father)
                  </option>
                  <option value="mother">
                    Mother (The new person is their Mother)
                  </option>
                  <option value="spouse">Spouse</option>
                  <option value="child">Child</option>
                  <option value="sibling">Sibling</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  New Relative&apos;s Full Name
                </label>
                <input
                  type="text"
                  value={relativeName}
                  onChange={(e) => setRelativeName(e.target.value)}
                  placeholder="e.g., Grandfather's Name"
                  className="w-full px-4 py-2 mt-1 border rounded-md text-black"
                  required
                />
              </div>

              {message && (
                <p
                  className={`text-sm font-medium ${message.includes("Error") ? "text-red-600" : "text-green-600"}`}
                >
                  {message}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  loading ||
                  !basePersonId ||
                  !relativeName.trim() ||
                  !relationshipType
                }
                className="w-full px-4 py-2 text-white bg-gray-900 rounded-md hover:bg-gray-800 disabled:opacity-50"
              >
                {loading ? "Linking..." : "Add to Family Web"}
              </button>
            </form>
          )}
        </div>

        {/* Right Side: Visual Network Log */}
        <div className="p-8 bg-gray-900 rounded-xl shadow-sm border border-gray-800 text-white">
          <h2 className="text-xl font-bold mb-6 border-b border-gray-700 pb-2">
            Your Kinship Network
          </h2>

          {relationships.length === 0 ? (
            <p className="text-gray-400 italic text-sm">
              No connections mapped yet.
            </p>
          ) : (
            <ul className="space-y-4">
              {relationships.map((rel) => {
                const basePerson = unwrapRelation(rel.person);
                const relative = unwrapRelation(rel.relative);
                return (
                  <li
                    key={rel.id}
                    className="flex items-center gap-3 bg-gray-800 p-3 rounded-lg border border-gray-700"
                  >
                    <span className="font-semibold text-blue-300">
                      {basePerson?.full_name}
                    </span>
                    <span className="text-xs text-gray-400 uppercase tracking-wide">
                      &rarr; {rel.relationship_type} is &rarr;
                    </span>
                    <span className="font-semibold text-green-300">
                      {relative?.full_name}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
