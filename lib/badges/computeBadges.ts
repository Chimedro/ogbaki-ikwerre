export interface GrowthBadgeActivity {
  isMentor: boolean;
  mentorshipsCount: number;
  spotlightsCount: number;
  postsCount: number;
  languageContribCount: number;
  languageMasteredCount: number;
  storiesCount: number;
  artifactsCount: number;
  cheersAndReactionsCount: number;
  connectionsCount: number;
}

export interface GrowthBadge {
  id: string;
  icon: string;
  label: string;
  description: string;
  earned: boolean;
  progressText: string;
  colorClass: string;
}

export function computeGrowthBadges(
  activity: GrowthBadgeActivity
): GrowthBadge[] {
  const mentorEarned = activity.isMentor || activity.mentorshipsCount >= 1;
  const creatorEarned = activity.spotlightsCount >= 1 || activity.postsCount >= 2;
  const scholarEarned =
    activity.languageContribCount >= 1 || activity.languageMasteredCount >= 3;
  const stewardEarned = activity.storiesCount >= 1 || activity.artifactsCount >= 1;
  const supporterCount =
    activity.cheersAndReactionsCount + activity.connectionsCount;
  const supporterEarned = supporterCount >= 3;

  return [
    {
      id: "mentor",
      icon: "🧭",
      label: "Mentor & Guide",
      description: "Open to mentoring or providing opportunities for youths.",
      earned: mentorEarned,
      progressText: mentorEarned
        ? "Unlocked"
        : "Turn on Open to Mentor or post a mentorship",
      colorClass: "bg-purple-50 text-purple-900 border-purple-200",
    },
    {
      id: "creator",
      icon: "🚀",
      label: "Youth Creator",
      description: "Actively shares skills, music, wins, or drops in the hub.",
      earned: creatorEarned,
      progressText: creatorEarned
        ? "Unlocked"
        : `${Math.min(activity.postsCount, 2)}/2 posts or 1 Youth Spotlight`,
      colorClass: "bg-amber-50 text-amber-900 border-amber-200",
    },
    {
      id: "scholar",
      icon: "🗣️",
      label: "Ikwerre Scholar",
      description: "Contributes words or masters Ikwerre in the Academy.",
      earned: scholarEarned,
      progressText: scholarEarned
        ? "Unlocked"
        : `${Math.min(activity.languageMasteredCount, 3)}/3 Academy cards or 1 word shared`,
      colorClass: "bg-emerald-50 text-emerald-900 border-emerald-200",
    },
    {
      id: "steward",
      icon: "🏺",
      label: "Heritage Keeper",
      description: "Preserves oral histories or Living Museum treasures.",
      earned: stewardEarned,
      progressText: stewardEarned
        ? "Unlocked"
        : "Share 1 story or upload 1 archive item",
      colorClass: "bg-orange-50 text-orange-900 border-orange-200",
    },
    {
      id: "supporter",
      icon: "🔥",
      label: "Community Supporter",
      description: "Cheers creators, reacts to posts, and connects kinsfolk.",
      earned: supporterEarned,
      progressText: supporterEarned
        ? "Unlocked"
        : `${Math.min(supporterCount, 3)}/3 boosts, reactions, or connections`,
      colorClass: "bg-blue-50 text-blue-900 border-blue-200",
    },
  ];
}
