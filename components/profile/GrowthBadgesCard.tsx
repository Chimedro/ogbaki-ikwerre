import Link from "next/link";
import {
  computeGrowthBadges,
  type GrowthBadgeActivity,
} from "@/lib/badges/computeBadges";

export default function GrowthBadgesCard({
  activity,
}: {
  activity: GrowthBadgeActivity;
}) {
  const badges = computeGrowthBadges(activity);
  const earnedCount = badges.filter((b) => b.earned).length;

  return (
    <section className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            Growth &amp; Community Badges
          </h2>
          <p className="text-xs text-gray-500">
            Unlocked automatically as you mentor, create, learn, and support
            kinsfolk.
          </p>
        </div>
        <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900">
          {earnedCount} / {badges.length} Unlocked
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {badges.map((badge) => (
          <div
            key={badge.id}
            className={`rounded-xl border p-3.5 space-y-1.5 ${
              badge.earned
                ? badge.colorClass
                : "bg-gray-50 border-gray-200 text-gray-500 opacity-80"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg">{badge.icon}</span>
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                  badge.earned
                    ? "bg-white/80 text-gray-900"
                    : "bg-gray-200 text-gray-600"
                }`}
              >
                {badge.earned ? "Earned" : "Next Goal"}
              </span>
            </div>
            <p className="text-sm font-bold text-gray-900">{badge.label}</p>
            <p className="text-[11px] leading-snug">{badge.description}</p>
            <p className="text-[10px] font-semibold pt-1">
              {badge.progressText}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
        <Link href="/youth" className="text-amber-700 hover:underline">
          Youth &amp; Creators Hub &rarr;
        </Link>
        <Link href="/opportunities" className="text-purple-700 hover:underline">
          Mentorship &amp; Help Board &rarr;
        </Link>
        <Link href="/language/learn" className="text-green-700 hover:underline">
          Ikwerre Academy &rarr;
        </Link>
      </div>
    </section>
  );
}
