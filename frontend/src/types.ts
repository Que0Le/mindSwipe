import type { AnswerType, PartKey } from "./answers";

export interface Choice {
  id: string;
  text: string;
}

// --- identity / tenancy ----------------------------------------------------

export type Role = "student" | "teacher" | "author" | "tenant_admin";

// Per-tenant feature flags (tenant_config.flags). Only the classroom is
// switched per school; the database may hold older flags, which are ignored.
export interface Flags {
  classroom: boolean; // groups, library, tasks
}

export const DEFAULT_FLAGS: Flags = {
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
  /** private · unlisted (anyone with the link) · public (also in Explore) */
  visibility: Visibility;
  publishedAt: string | null;
}

export type Visibility = "private" | "unlisted" | "public";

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
  /** Teacher's view of the key only: a number's tolerance. */
  tolerance?: string;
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
