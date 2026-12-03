export type Relation<T> = T | T[] | null | undefined;

/**
 * Normalizes a Supabase joined relation that PostgREST returns as a single
 * object at runtime, but which `@supabase/supabase-js` infers as `T[]` when
 * generated database types are not provided.
 */
export function unwrapRelation<T>(value: Relation<T>): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

export interface Profile {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url?: string | null;
  bio: string | null;
  role?: string | null;
  current_location?: string | null;
  is_diaspora?: boolean;
  profession?: string | null;
  is_mentor?: boolean;
  mentor_topics?: string | null;
  open_to_help?: string | null;
}

export interface LineageNode {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  node_type: string;
  description?: string | null;
  created_at?: string;
}

export interface Person {
  id: string;
  full_name: string;
  biography: string | null;
  gender: string | null;
  date_of_birth: string | null;
  date_of_death: string | null;
  is_living?: boolean | null;
  profile_id: string | null;
  created_by: string | null;
}

export interface PersonRelationship {
  id: string;
  person_id: string;
  related_person_id: string;
  relationship_type: string;
  created_by?: string | null;
  person?: Relation<Pick<Person, "id" | "full_name">>;
  relative?: Relation<Pick<Person, "id" | "full_name">>;
}

export interface LineageClaim {
  id: string;
  person_id: string;
  lineage_node_id: string;
  submitted_by: string;
  status: string;
  reason?: string | null;
  created_at: string;
  people?: Relation<Pick<Person, "full_name">>;
  lineage_nodes?: Relation<Pick<LineageNode, "name" | "node_type">>;
}

export interface Organization {
  id: string;
  name: string;
  org_type: string;
  lineage_node_id: string;
  description?: string | null;
  activity_status?: string | null;
  created_at?: string;
  lineage_nodes?: Relation<Pick<LineageNode, "name" | "slug">>;
}

export interface OrganizationMembership {
  id: string;
  organization_id: string;
  profile_id: string;
  person_id: string | null;
  role: string;
  status: string;
  created_at: string;
}

export interface Position {
  id: string;
  title: string;
  position_type: string;
  authority_category?: string | null;
  description?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  person_id: string;
  organization_id: string;
  is_active?: boolean;
  created_at?: string;
  people?: Relation<Pick<Person, "id" | "full_name">>;
  organizations?: Relation<
    Pick<Organization, "name"> & {
      lineage_nodes?: Relation<Pick<LineageNode, "name">>;
    }
  >;
}

export interface Meeting {
  id: string;
  organization_id: string;
  title: string;
  meeting_date: string;
  location: string | null;
  meeting_type?: string | null;
  description?: string | null;
  host_name?: string | null;
  chairperson_name?: string | null;
  status?: string | null;
  organizations?: Relation<
    Pick<Organization, "name"> & {
      lineage_nodes?: Relation<Pick<LineageNode, "name" | "slug">>;
    }
  >;
}

export interface MeetingAgenda {
  id: string;
  meeting_id: string;
  title: string;
  description: string | null;
  position: number;
  status: string;
  created_at: string;
}

export interface MeetingAttendee {
  id: string;
  meeting_id: string;
  profile_id: string;
  person_id: string | null;
  attendance_type: string;
  represented_node_id: string | null;
  rsvp_status: string;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
  lineage_nodes?: Relation<Pick<LineageNode, "name">>;
}

export interface MeetingMinute {
  id: string;
  meeting_id: string;
  summary: string;
  recorded_by: string | null;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface MeetingDecision {
  id: string;
  meeting_id: string;
  title: string;
  decision: string;
  status: string;
  linked_project_id: string | null;
  created_at: string;
  projects?: Relation<Pick<Project, "id" | "title">>;
}

export interface MeetingStream {
  meeting_id: string;
  stream_mode: "built_in_room" | "external_link";
  room_secret: string;
  stream_url: string | null;
  stream_note: string | null;
  is_live: boolean;
  started_by: string | null;
  updated_at: string;
}

export interface Project {
  id: string;
  organization_id: string;
  title: string;
  description: string;
  project_category?: string | null;
  status: string | null;
  target_amount: number | null;
  collected_amount: number | null;
  created_at: string;
  organizations?: Relation<
    Pick<Organization, "name"> & {
      lineage_nodes?: Relation<Pick<LineageNode, "name" | "slug">>;
    }
  >;
}

export interface ProjectUpdate {
  id: string;
  project_id: string;
  title: string;
  content: string;
  author_id: string | null;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface Contribution {
  id: string;
  project_id: string | null;
  organization_id: string | null;
  member_profile_id: string | null;
  member_person_id: string | null;
  amount: number;
  purpose: string;
  status: string;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface Story {
  id: string;
  title: string;
  story_type: string;
  content: string;
  audio_url?: string | null;
  speaker_name?: string | null;
  language_spoken?: string | null;
  recorded_year?: string | null;
  translation?: string | null;
  lineage_node_id: string | null;
  contributor_id: string;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
  lineage_nodes?: Relation<Pick<LineageNode, "name" | "slug">>;
}

export interface Artifact {
  id: string;
  title: string;
  description: string | null;
  artifact_type?: string | null;
  file_url: string;
  external_media_url?: string | null;
  era_label?: string | null;
  location_label?: string | null;
  rights_holder?: string | null;
  visibility?: string | null;
  lineage_node_id: string;
  submitted_by: string;
  status?: string | null;
  created_at: string;
  lineage_nodes?: Relation<Pick<LineageNode, "name" | "node_type">>;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface Exhibition {
  id: string;
  title: string;
  slug: string | null;
  subtitle: string | null;
  description: string;
  exhibition_type: string;
  cover_image_url: string | null;
  era_span: string | null;
  lineage_node_id: string | null;
  curator_id: string | null;
  is_featured: boolean;
  created_at: string;
  lineage_nodes?: Relation<Pick<LineageNode, "name" | "slug">>;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface ExhibitionItem {
  id: string;
  exhibition_id: string;
  artifact_id: string | null;
  story_id: string | null;
  curator_note: string | null;
  position: number;
  created_at: string;
  artifacts?: Relation<Artifact>;
  stories?: Relation<Story>;
}

export interface TimelineEvent {
  id: string;
  title: string;
  year_label: string;
  sort_year: number;
  era: string;
  summary: string;
  lineage_node_id: string | null;
  artifact_id: string | null;
  story_id: string | null;
  created_by: string | null;
  status: string;
  created_at: string;
  lineage_nodes?: Relation<Pick<LineageNode, "name" | "slug">>;
  artifacts?: Relation<Pick<Artifact, "id" | "title">>;
  stories?: Relation<Pick<Story, "id" | "title">>;
}

export interface LanguageEntry {
  id: string;
  word: string;
  meaning: string;
  category: string;
  pronunciation: string | null;
  dialect?: string | null;
  example_sentence?: string | null;
  example_translation?: string | null;
  audio_url?: string | null;
  contributor_id: string;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface LanguageLesson {
  id: string;
  level_number: number;
  lesson_order: number;
  title: string;
  summary: string | null;
  lesson_body: string;
  dialect_notes: string | null;
  practice_prompt: string | null;
  audio_url: string | null;
  author_id: string | null;
  status: string;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface LanguageProgress {
  id: string;
  profile_id: string;
  item_type: "entry" | "lesson";
  item_id: string;
  mastery_level: number;
  updated_at: string;
}

export interface Opportunity {
  id: string;
  title: string;
  opp_type: string;
  description: string;
  lineage_node_id: string | null;
  provider_id: string;
  status?: string | null;
  location?: string | null;
  is_remote?: boolean;
  application_url?: string | null;
  skill_guild?: string | null;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
  lineage_nodes?: Relation<Pick<LineageNode, "name">>;
}

export interface OpportunityRequest {
  id: string;
  opportunity_id: string | null;
  mentor_id: string;
  requester_id: string;
  request_kind: "mentorship" | "apply" | "help_offer";
  goal_message: string;
  status: "pending" | "accepted" | "completed" | "declined";
  mentor_reply: string | null;
  created_at: string;
  updated_at: string;
  opportunities?: Relation<Pick<Opportunity, "id" | "title" | "opp_type">>;
  mentor?: Relation<Pick<Profile, "id" | "display_name" | "avatar_url">>;
  requester?: Relation<Pick<Profile, "id" | "display_name" | "avatar_url">>;
}

export interface CulturalEvent {
  id: string;
  title: string;
  event_type: string;
  description: string;
  event_date: string;
  location: string;
  lineage_node_id: string | null;
  organizer_id: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
  lineage_nodes?: Relation<Pick<LineageNode, "name">>;
}

export interface EventRsvp {
  id: string;
  event_id: string;
  profile_id: string;
  status: string;
  created_at: string;
}

export interface Business {
  id: string;
  name: string;
  business_type: string;
  description: string;
  contact_info: string;
  location: string;
  is_diaspora?: boolean;
  website?: string | null;
  lineage_node_id: string | null;
  owner_id: string;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
  lineage_nodes?: Relation<Pick<LineageNode, "name">>;
}

export interface WallPost {
  id: string;
  lineage_node_id: string | null;
  author_id: string;
  title?: string | null;
  post_type?: string | null;
  content: string;
  media_url?: string | null;
  media_type?: string | null;
  media_name?: string | null;
  promo_url?: string | null;
  skill_tag?: string | null;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name" | "avatar_url" | "is_diaspora">>;
  lineage_nodes?: Relation<Pick<LineageNode, "name" | "slug">>;
}

export interface MemberConnection {
  id: string;
  requester_id: string;
  recipient_id: string;
  status: string;
  relationship_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PostComment {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name" | "avatar_url">>;
}

export interface PostReaction {
  id: string;
  post_id: string;
  profile_id: string;
  reaction_type: string;
  created_at: string;
}

export interface Notification {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  type: string;
  title: string;
  body: string | null;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface DirectMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  attachment_size: number | null;
  is_read: boolean;
  created_at: string;
}

export interface OrganizationMessage {
  id: string;
  organization_id: string;
  sender_id: string;
  content: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  attachment_size: number | null;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name" | "avatar_url">>;
}

export interface RecordCorrection {
  id: string;
  record_type: "person" | "story" | "artifact";
  record_id: string;
  record_title: string;
  field_name: string;
  field_label: string;
  suggested_value: string | null;
  explanation: string;
  previous_snapshot: string | null;
  submitted_by: string;
  status: string;
  reviewer_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name">>;
}

export interface YouthSpotlight {
  id: string;
  profile_id: string | null;
  creator_name: string;
  spotlight_type:
    | "celeb"
    | "musician"
    | "creator"
    | "skill_leader"
    | "athlete"
    | "entrepreneur";
  skill_guild: string;
  headline: string;
  bio: string;
  media_url: string | null;
  media_type: string | null;
  external_url: string | null;
  lineage_node_id: string | null;
  is_featured: boolean;
  submitted_by: string | null;
  created_at: string;
  profiles?: Relation<Pick<Profile, "display_name" | "avatar_url" | "is_diaspora">>;
  lineage_nodes?: Relation<Pick<LineageNode, "name" | "slug">>;
}

export interface YouthCheer {
  id: string;
  spotlight_id: string;
  profile_id: string;
  created_at: string;
}

export type MemberStatusType = "text" | "image" | "video" | "link";
export type MemberStatusVisibility = "connections" | "community";

export interface MemberStatus {
  id: string;
  author_id: string;
  status_type: MemberStatusType;
  text_content: string | null;
  background_color: string;
  media_url: string | null;
  media_name: string | null;
  media_size: number | null;
  link_url: string | null;
  link_title: string | null;
  visibility: MemberStatusVisibility;
  created_at: string;
  expires_at: string;
  profiles?: Relation<Pick<Profile, "id" | "display_name" | "avatar_url" | "is_diaspora">>;
}

export interface MemberStatusView {
  status_id: string;
  viewer_id: string;
  viewed_at: string;
  profiles?: Relation<Pick<Profile, "id" | "display_name" | "avatar_url">>;
}
