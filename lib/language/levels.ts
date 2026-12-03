export interface CurriculumLevel {
  level: number;
  title: string;
  shortTitle: string;
  description: string;
  categories: string[];
  badgeClass: string;
  accentClass: string;
}

export const CURRICULUM_LEVELS: CurriculumLevel[] = [
  {
    level: 1,
    title: "Level 1: Greetings & Courtesies",
    shortTitle: "Greetings",
    description:
      "Begin with warm everyday greetings, respect phrases, and welcoming expressions.",
    categories: ["greeting"],
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    accentClass: "border-emerald-500 bg-emerald-50/60",
  },
  {
    level: 2,
    title: "Level 2: Core Words & Everyday Life",
    shortTitle: "Core Words",
    description:
      "Build essential vocabulary for family, home, food, lineage, and daily conversation.",
    categories: ["word"],
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
    accentClass: "border-blue-500 bg-blue-50/60",
  },
  {
    level: 3,
    title: "Level 3: Proverbs (Ilu) & Elder Wisdom",
    shortTitle: "Proverbs",
    description:
      "Learn traditional sayings used in council meetings, family talks, and mentorship.",
    categories: ["proverb"],
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    accentClass: "border-amber-500 bg-amber-50/60",
  },
  {
    level: 4,
    title: "Level 4: Idioms & Folk Songs",
    shortTitle: "Idioms & Songs",
    description:
      "Practice expressive idioms, chants, and traditional song lines with elders' audio.",
    categories: ["idiom", "song"],
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
    accentClass: "border-purple-500 bg-purple-50/60",
  },
  {
    level: 5,
    title: "Level 5: Grammar & Cultural Fluency",
    shortTitle: "Fluency & Notes",
    description:
      "Deepen sentence structure, dialect comparisons, and full cultural speaking fluency.",
    categories: ["lesson"],
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
    accentClass: "border-indigo-500 bg-indigo-50/60",
  },
];

export function getLevelForCategory(category: string): number {
  const match = CURRICULUM_LEVELS.find((lvl) =>
    lvl.categories.includes(category)
  );
  return match?.level ?? 2;
}
