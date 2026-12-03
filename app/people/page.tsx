import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import PeopleDirectoryClient from "@/components/people/PeopleDirectoryClient";
import type { Person } from "@/types/database";

type PersonCardRow = Pick<
  Person,
  "id" | "full_name" | "biography" | "gender" | "date_of_death" | "is_living"
>;

async function PeopleDirectoryContent() {
  await connection();
  const supabase = await createClient();

  const { data: people } = await supabase
    .from("people")
    .select("id, full_name, biography, gender, date_of_death, is_living")
    .order("full_name", { ascending: true });

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            People of Iwhuruohna
          </h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            The human network of our culture. Discover historical ancestors,
            traditional leaders, and living community members.
          </p>
        </div>

        <PeopleDirectoryClient people={(people || []) as PersonCardRow[]} />
      </div>
    </div>
  );
}

export default function PeopleDirectoryPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading people directory...
        </div>
      }
    >
      <PeopleDirectoryContent />
    </Suspense>
  );
}
