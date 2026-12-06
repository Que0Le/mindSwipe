import type { AnswerType, PartKey } from "./answers";

export interface Choice {
  id: string;
  text: string;
}

export interface Answer {
  correct: string[];
  explanation: string;
}

export interface Post {
  id: number;
  publicId: string;
  kind: "text" | "card";
  topic: string;
  difficulty: number;
  questionType: "mcq" | "reading";
  prompt: string;
  bodyHtml: string;
  choices: Choice[];
  answer: Answer;
  detailHtml: string;
  tags: string[];
  likeCount: number;
  createdAt: string;
}

export interface FeedPage {
  items: Post[];
  nextCursor: number | null;
  hasMore: boolean;
}

// --- identity / tenancy ----------------------------------------------------

export type Role = "student" | "teacher" | "author" | "tenant_admin";

// Per-tenant feature flags — the same codebase renders different surfaces per
// archetype (Public / Paid / Private) purely from these.
export interface Flags {
  ads: boolean;
  provider_analytics: boolean;
  authoring: boolean;
  advanced: boolean;
  monitoring_dashboard: boolean;
  classroom: boolean; // Phase 3: groups, library, tasks
}

export const DEFAULT_FLAGS: Flags = {
  ads: false,
  provider_analytics: false,
  authoring: false,
  advanced: false,
  monitoring_dashboard: false,
  classroom: false,
};

export interface Identity {
  userId: string;
  isAnonymous: boolean;
  tenantId: number | null;
  role: Role | null;
  displayName: string | null;
  plan: string | null;
  flags: Flags;
}

// --- dashboard -------------------------------------------------------------

export interface Stats {
  answered: number;
  correct: number;
  likes: number;
  viewed: number;
}

export interface TopicMastery {
  topic: string;
  answered: number;
  correct: number;
}

export interface Playlist {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  count: number;
  createdBy: string | null;
  visibility: "tenant" | "public";
  color: string | null;
}

// A card reference for a playlist's ordered items.
export interface CardRef {
  id: number;
  prompt: string;
  subject: string;
  topic: string;
}

export interface PlaylistItem extends CardRef {
  position: number;
}

// A fuller card row for the curation pool table (sortable + expandable).
export interface PoolCard {
  id: number;
  prompt: string;
  subject: string;
  topic: string;
  difficulty: number;
  createdAt: string;
  choices: Choice[];
  correct: string[];
  explanation: string;
  visibility: "tenant" | "public";
}

export interface Assignment {
  id: number;
  title: string;
  description: string | null;
  sourceType: "playlist" | "topic";
  playlistId: number | null;
  topic: string | null;
  assignee: string | null; // null = whole tenant
  dueAt: string | null;
  progress: { total: number; attempted: number; correct: number };
}

export interface Distractor {
  choiceId: string;
  text: string;
  pickRate: number;
  isCorrect: boolean;
}

export interface CardInsight {
  postId: number;
  position: number;
  prompt: string;
  attempts: number;
  students: number;
  correctRate: number | null;
  medianMs: number | null;
  distractors: Distractor[];
}

export interface StudentEffort {
  userId: string;
  displayName: string | null;
  role: Role;
  answered: number;
  accuracy: number | null;
  medianMs: number | null;
  lastAt: string | null;
}

export interface ClassTopic {
  subject: string | null;
  topic: string | null;
  attempts: number;
  students: number;
  accuracy: number | null;
}

export interface StudentTopic {
  subject: string | null;
  topic: string | null;
  answered: number;
  accuracy: number | null;
}

export type Segment = "inactive" | "at-risk" | "on-track" | "ahead";

export interface Insight {
  kind: "warn" | "info" | "good";
  text: string;
}

// A swipe session always runs over one of these sources.
export type FeedSource =
  | { type: "all" }
  | { type: "topic"; topic: string }
  | { type: "random"; topics: string[] }
  | { type: "playlist"; playlistId: number; title?: string }
  | { type: "assignment"; assignmentId: number; title?: string }
  | { type: "review" };

/** Spaced repetition: cards due now, and the next date if none are. */
export interface ReviewSummary {
  due: number;
  nextOn: string | null; // YYYY-MM-DD
}

// --- comments (teacher-moderated student discussion) -----------------------

export type ModerationStatus = "pending" | "approved" | "rejected";

export interface Comment {
  id: number;
  postId: number;
  body: string;
  status: ModerationStatus;
  mine: boolean;
  authorName: string | null;
  createdAt: string;
}

// --- authoring (draft → review → publish) ----------------------------------

// What the editor collects / submits. visibility: 'tenant' (own school) | 'public'.
export interface DraftInput {
  subject: string;
  topic: string;
  difficulty: number; // 1 leicht · 2 mittel · 3 schwer
  prompt: string;
  choices: Choice[];
  correct: string[]; // ids of the correct choice(s)
  explanation: string;
  visibility: "tenant" | "public";
}

// A card as seen in the author's drafts list / the staff review queue.
export interface Draft {
  id: number;
  status: ModerationStatus;
  subject: string;
  topic: string;
  difficulty: number;
  prompt: string;
  choices: Choice[];
  correct: string[];
  explanation: string;
  visibility: "tenant" | "public";
  mine: boolean;
  reviewNote: string | null;
  createdAt: string;
}

// --- classroom (Phase 3) -----------------------------------------------------

export type { AnswerType, PartKey, Response as PartResponse } from "./answers";

/** One part (a, b, c) of a question, as the teacher edits it. */
export interface QPart {
  id?: number;
  prompt: string;
  answerType: AnswerType;
  choices: Choice[];
  key: PartKey;
  solution: string;
  points: number;
}

export interface Question {
  id?: number;
  text: string;
  topic: string;
  parts: QPart[];
}

/** A set in the library: ours (template, packId set) or the teacher's own. */
export interface QSet {
  id: number;
  title: string;
  folder: string | null;
  description: string | null;
  tags: string[];
  subject: string | null;
  packId: number | null;
  packTitle: string | null;
  mine: boolean;
  version: number;
  clonedFrom: number | null;
  clonedVersion: number | null;
  questionCount: number;
  updatedAt: string;
}

export interface SetDraft {
  id?: number;
  title: string;
  folder: string;
  description: string;
  tags: string[];
  subject: string;
  questions: Question[];
}

export interface ClassGroup {
  id: number;
  tenantId: number;
  name: string;
  kind: string;
  /** The subjects I teach in this group (several: a switch on its page). */
  subjects: string[];
  students: number;
  /** A free label such as "2026/27" or "WS 26". */
  period: string | null;
  /** Archived: no longer under My groups, takes no answers. */
  archivedAt: string | null;
  /** The group this one continues, and the one that continues it. */
  previous: GroupLink | null;
  next: GroupLink | null;
}

export interface GroupLink {
  id: number;
  label: string;
}

/** A member of a group as its teachers see it. */
export interface GroupPerson {
  role: "student" | "teacher";
  userId: string;
  name: string;
  username: string | null;
  hasOwnAccount: boolean;
}

export interface Credentials {
  userId: string;
  username: string;
  password: string;
  name?: string;
}

export type TaskKind = "in_class" | "homework" | "extra";

/** A part as students see it: no key. */
export interface TaskPart {
  id: number;
  label: string;
  prompt: string;
  type: AnswerType;
  points: number;
  choices: Choice[];
}

export interface TaskQuestion {
  id: number;
  no: number;
  text: string;
  parts: TaskPart[];
}

/** A part as the player shows it: a task's part, or in practice also
 *  "reveal" (nothing to answer, a tap shows the solution; migration 0032). */
export interface PlayerPart extends Omit<TaskPart, "type"> {
  type: AnswerType | "reveal";
}
export interface PlayerQuestion extends Omit<TaskQuestion, "parts"> {
  parts: PlayerPart[];
}

export interface Task {
  id: number;
  groupId: number;
  groupName: string | null;
  setId: number | null;
  title: string;
  kind: TaskKind;
  startsAt: string | null; // null: not handed out yet, students don't see it
  subject: string | null;
  dueAt: string | null;
  topics: string[];
  totalPoints: number;
  questions: TaskQuestion[];
  modified: boolean; // edited for this class after handing out
  archivedAt: string | null; // hidden from students, kept for the teacher
  createdAt: string;
}

/** One student's answer to one part, graded (teacher view). */
export interface TaskAnswer {
  userId: string;
  partId: number;
  response: { value?: string; choices?: string[] };
  correct: boolean;
  earned: number;
  points: number;
}

/** A list's result for the whole class (no names). */
export interface TaskOverview {
  taskId: number;
  students: number; // in the group now
  finished: number; // answered every part
  earned: number;
  possible: number;
  answers: number; // parts answered, everyone together
}

/** What a student gets back after answering a part. */
export interface PartFeedback {
  partId: number;
  response: { value?: string; choices?: string[] };
  correct: boolean;
  earned: number;
  points: number;
  key: string | string[] | null;
  solution: string | null;
  /** Practice only: the wrong answer was the set's trap. The set's note on
   *  why it tempts ("" if none); null or absent otherwise. */
  trap?: string | null;
  /** Practice, reveal parts: how everyone reacted, and one's own reaction. */
  reactions?: Reactions;
}

export type ReactionKind = "groan" | "lol" | "heard";
export interface Reactions {
  groan: number;
  lol: number;
  heard: number;
  mine: ReactionKind | null;
}

/** A public set as Explore lists it. */
export interface PublicSet {
  id: number;
  title: string;
  description: string | null;
  subject: string | null;
  tags: string[];
  author: string | null;
  questions: number;
  /** Distinct people who practised it. */
  learners: number;
  /** Parts the caller has answered. */
  mine: number;
  publishedAt: string;
  updatedAt: string;
}

/** A set to practise: what the player shows, never a key. */
export interface PracticeSet {
  id: number;
  title: string;
  description: string | null;
  subject: string | null;
  tags: string[];
  author: string | null;
  totalPoints: number;
  questions: PlayerQuestion[];
}
