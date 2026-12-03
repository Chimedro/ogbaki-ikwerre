"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

interface TreePerson {
  id: string;
  full_name: string;
  is_living: boolean | null;
  gender: string | null;
}

interface TreeEdge {
  person_id: string;
  related_person_id: string;
  relationship_type: string;
}

interface RelativeNode {
  person: TreePerson;
  roleLabel: string;
}

function uniqueRelatives(items: RelativeNode[]): RelativeNode[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.person.id)) return false;
    seen.add(item.person.id);
    return true;
  });
}

function PersonTreeCard({
  person,
  roleLabel,
  isFocus = false,
  onFocus,
}: {
  person: TreePerson;
  roleLabel: string;
  isFocus?: boolean;
  onFocus: (id: string) => void;
}) {
  return (
    <div
      className={`rounded-xl border p-3 min-w-[165px] max-w-[210px] transition-all shadow-xs ${
        isFocus
          ? "bg-gray-900 border-amber-400 text-white ring-4 ring-amber-100"
          : "bg-white border-gray-200 text-gray-900 hover:border-blue-400"
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span
          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
            isFocus
              ? "bg-amber-400 text-gray-950"
              : "bg-blue-50 text-blue-800"
          }`}
        >
          {roleLabel}
        </span>
        {person.is_living === false && (
          <span
            className={`text-[10px] ${
              isFocus ? "text-amber-200" : "text-gray-400"
            }`}
          >
            Ancestor
          </span>
        )}
      </div>

      <p
        className={`font-bold text-sm truncate ${
          isFocus ? "text-white" : "text-gray-900"
        }`}
      >
        {person.full_name}
      </p>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
        {!isFocus ? (
          <button
            type="button"
            onClick={() => onFocus(person.id)}
            className="font-semibold text-blue-700 hover:underline"
          >
            Focus Tree
          </button>
        ) : (
          <span className="text-gray-300">Selected</span>
        )}
        <Link
          href={`/people/${person.id}`}
          className={`font-semibold hover:underline ${
            isFocus ? "text-amber-300" : "text-gray-500 hover:text-gray-900"
          }`}
        >
          Bio &rarr;
        </Link>
      </div>
    </div>
  );
}

interface FamilyTreeCanvasProps {
  rootPersonId: string;
  title?: string;
}

export default function FamilyTreeCanvas({
  rootPersonId,
  title = "Visual Family Tree",
}: FamilyTreeCanvasProps) {
  const supabase = useMemo(() => createClient(), []);
  const [peopleMap, setPeopleMap] = useState<Map<string, TreePerson>>(
    () => new Map()
  );
  const [edges, setEdges] = useState<TreeEdge[]>([]);
  const [focusedId, setFocusedId] = useState(rootPersonId);
  const [loading, setLoading] = useState(true);

  const fetchTreeData = useCallback(async () => {
    const [{ data: peopleData }, { data: relData }] = await Promise.all([
      supabase.from("people").select("id, full_name, is_living, gender"),
      supabase
        .from("person_relationships")
        .select("person_id, related_person_id, relationship_type"),
    ]);

    const map = new Map<string, TreePerson>();
    ((peopleData as TreePerson[] | null) ?? []).forEach((p) => {
      map.set(p.id, p);
    });

    return {
      map,
      edges: (relData as TreeEdge[] | null) ?? [],
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    fetchTreeData().then((res) => {
      if (cancelled) return;
      setPeopleMap(res.map);
      setEdges(res.edges);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchTreeData]);

  const family = useMemo(() => {
    const getRelationsFor = (targetId: string) => {
      const parents: RelativeNode[] = [];
      const children: RelativeNode[] = [];
      const spouses: RelativeNode[] = [];
      const siblings: RelativeNode[] = [];

      edges.forEach((edge) => {
        const type = edge.relationship_type.toLowerCase();

        if (edge.person_id === targetId) {
          const other = peopleMap.get(edge.related_person_id);
          if (!other) return;
          if (type === "father" || type === "mother" || type === "parent_of") {
            parents.push({
              person: other,
              roleLabel:
                type === "father"
                  ? "Father"
                  : type === "mother"
                    ? "Mother"
                    : "Parent",
            });
          } else if (type === "child" || type === "child_of") {
            children.push({ person: other, roleLabel: "Child" });
          } else if (type === "spouse" || type === "spouse_of") {
            spouses.push({ person: other, roleLabel: "Spouse" });
          } else if (type === "sibling" || type === "sibling_of") {
            siblings.push({ person: other, roleLabel: "Sibling" });
          }
        } else if (edge.related_person_id === targetId) {
          const other = peopleMap.get(edge.person_id);
          if (!other) return;
          if (type === "father" || type === "mother" || type === "parent_of") {
            children.push({ person: other, roleLabel: "Child" });
          } else if (type === "child" || type === "child_of") {
            parents.push({ person: other, roleLabel: "Parent" });
          } else if (type === "spouse" || type === "spouse_of") {
            spouses.push({ person: other, roleLabel: "Spouse" });
          } else if (type === "sibling" || type === "sibling_of") {
            siblings.push({ person: other, roleLabel: "Sibling" });
          }
        }
      });

      return {
        parents: uniqueRelatives(parents),
        children: uniqueRelatives(children),
        spouses: uniqueRelatives(spouses),
        siblings: uniqueRelatives(siblings),
      };
    };

    const focusPerson = peopleMap.get(focusedId) ?? null;
    const direct = getRelationsFor(focusedId);

    // Grandparents (parents of focused parents)
    const grandparents: RelativeNode[] = [];
    direct.parents.forEach((p) => {
      const pRels = getRelationsFor(p.person.id);
      pRels.parents.forEach((gp) => {
        grandparents.push({
          person: gp.person,
          roleLabel: "Grandparent",
        });
      });
    });

    // Also infer siblings who share a parent with focusedId
    const inferredSiblings: RelativeNode[] = [...direct.siblings];
    direct.parents.forEach((p) => {
      const parentKids = getRelationsFor(p.person.id).children;
      parentKids.forEach((kid) => {
        if (kid.person.id !== focusedId) {
          inferredSiblings.push({
            person: kid.person,
            roleLabel: "Sibling",
          });
        }
      });
    });

    // Grandchildren (children of focused children)
    const grandchildren: RelativeNode[] = [];
    direct.children.forEach((c) => {
      const cRels = getRelationsFor(c.person.id);
      cRels.children.forEach((gc) => {
        grandchildren.push({
          person: gc.person,
          roleLabel: "Grandchild",
        });
      });
    });

    return {
      focusPerson,
      grandparents: uniqueRelatives(
        grandparents.filter((g) => g.person.id !== focusedId)
      ),
      parents: direct.parents,
      spouses: direct.spouses,
      siblings: uniqueRelatives(
        inferredSiblings.filter((s) => s.person.id !== focusedId)
      ),
      children: direct.children,
      grandchildren: uniqueRelatives(
        grandchildren.filter((gc) => gc.person.id !== focusedId)
      ),
    };
  }, [edges, peopleMap, focusedId]);

  const hasAnyRelatives =
    family.grandparents.length > 0 ||
    family.parents.length > 0 ||
    family.spouses.length > 0 ||
    family.siblings.length > 0 ||
    family.children.length > 0 ||
    family.grandchildren.length > 0;

  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">{title}</h2>
          <p className="text-xs text-gray-500">
            Click <strong>Focus Tree</strong> on any relative to walk upward or
            downward across generations.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {focusedId !== rootPersonId && (
            <button
              type="button"
              onClick={() => setFocusedId(rootPersonId)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Reset Center
            </button>
          )}
          <Link
            href="/kinship"
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            + Map Relative
          </Link>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500 py-8 text-center">
          Drawing family connections...
        </p>
      ) : !family.focusPerson ? (
        <p className="text-sm text-gray-500 py-4">Person record not found.</p>
      ) : !hasAnyRelatives ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center space-y-2">
          <p className="text-sm font-medium text-gray-700">
            No family links recorded around{" "}
            <strong>{family.focusPerson.full_name}</strong> yet.
          </p>
          <p className="text-xs text-gray-500">
            Use the{" "}
            <Link href="/kinship" className="text-blue-600 underline">
              Kinship Builder
            </Link>{" "}
            to add parents, spouses, siblings, or children and watch this tree
            grow automatically.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="flex flex-col items-center space-y-3 min-w-[320px]">
            {/* Grandparents Tier */}
            {family.grandparents.length > 0 && (
              <>
                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                  Grandparents Generation
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  {family.grandparents.map((gp) => (
                    <PersonTreeCard
                      key={`gp-${gp.person.id}`}
                      person={gp.person}
                      roleLabel={gp.roleLabel}
                      onFocus={setFocusedId}
                    />
                  ))}
                </div>
                <div className="w-0.5 h-6 bg-amber-300" />
              </>
            )}

            {/* Parents Tier */}
            {family.parents.length > 0 && (
              <>
                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                  Parents Generation
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  {family.parents.map((p) => (
                    <PersonTreeCard
                      key={`parent-${p.person.id}`}
                      person={p.person}
                      roleLabel={p.roleLabel}
                      onFocus={setFocusedId}
                    />
                  ))}
                </div>
                <div className="w-0.5 h-6 bg-amber-400" />
              </>
            )}

            {/* Focus + Spouse + Siblings Tier */}
            <div className="w-full flex flex-col items-center gap-3 bg-[#fcfaf5] border border-amber-200/80 rounded-2xl p-4">
              <p className="text-[10px] font-bold uppercase tracking-widest text-amber-800">
                Focused Generation
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <PersonTreeCard
                  person={family.focusPerson}
                  roleLabel="Focus"
                  isFocus
                  onFocus={setFocusedId}
                />
                {family.spouses.map((sp) => (
                  <div
                    key={`spouse-${sp.person.id}`}
                    className="flex items-center gap-2"
                  >
                    <span className="text-red-500 font-bold text-sm">♥</span>
                    <PersonTreeCard
                      person={sp.person}
                      roleLabel={sp.roleLabel}
                      onFocus={setFocusedId}
                    />
                  </div>
                ))}
              </div>

              {family.siblings.length > 0 && (
                <div className="pt-2 border-t border-amber-200/60 w-full flex flex-col items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Siblings
                  </span>
                  <div className="flex flex-wrap justify-center gap-3">
                    {family.siblings.map((sib) => (
                      <PersonTreeCard
                        key={`sib-${sib.person.id}`}
                        person={sib.person}
                        roleLabel={sib.roleLabel}
                        onFocus={setFocusedId}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Children Tier */}
            {family.children.length > 0 && (
              <>
                <div className="w-0.5 h-6 bg-green-400" />
                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                  Children Generation
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  {family.children.map((c) => (
                    <PersonTreeCard
                      key={`child-${c.person.id}`}
                      person={c.person}
                      roleLabel={c.roleLabel}
                      onFocus={setFocusedId}
                    />
                  ))}
                </div>
              </>
            )}

            {/* Grandchildren Tier */}
            {family.grandchildren.length > 0 && (
              <>
                <div className="w-0.5 h-6 bg-green-300" />
                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                  Grandchildren Generation
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  {family.grandchildren.map((gc) => (
                    <PersonTreeCard
                      key={`gc-${gc.person.id}`}
                      person={gc.person}
                      roleLabel={gc.roleLabel}
                      onFocus={setFocusedId}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
