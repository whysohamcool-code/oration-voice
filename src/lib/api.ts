/**
 * Calls into the backend (Edge Functions).
 *
 * Everything privileged lives behind these: the client asks, the server
 * decides (PRD F0). Errors come back as plain sentences safe to show a student.
 */

import { callFunction, supabase } from './supabase'
type AssessmentKind = string
import type { Acoustics } from './acoustics'

export interface ScoreResult {
  score: number
  mean: number
  band: 'low' | 'moderate' | 'high' | 'severe'
  offerSupport: boolean
  /** True when the student's teacher was told a conversation might help. */
  teacherNotified?: boolean
}

export interface Cohort {
  id: string
  name: string
  inviteCode: string
}

export interface SessionPlan {
  /**
   * Which rung this session belongs to. Sent back on completion, stored with
   * the take, and used by the home screen to mark where a student is on the
   * climb.
   *
   * The server still decides all of it — which prompt, how long, when to move
   * on. What the home screen shows is only the *home* stages, as a place you
   * have reached rather than a set of locks: no class rungs a student cannot
   * start alone, and nothing they are told they have failed to unlock.
   */
  rung: { id: string; order_index: number; title: string; description: string; context: 'home' | 'class' }
  reps: number
  prompt?: { id: string; text: string }
  promptReason?: 'due_repeat' | 'at_level' | 'new_for_variety'
  promptPriorReps: number
  drill?: { id: string; title: string; say: string | null; instructions: string; kind: string; skill: string; timed: boolean } | null
  reframe?: { id: string; worry: string; counters: string[] } | null
  /**
   * The open task, if there is one.
   *
   * `brief` is the whole of what the student reads about *this* task. `id`
   * travels with the recording so the take can be attached to it.
   */
  task?: { id: string; brief: string; targetSeconds: number; dueAt: string | null } | null
  /**
   * True when this student has used up today's listening budget and the app
   * should stop offering a session (`_shared/budget.ts`).
   *
   * A boolean because the home screen branches on it in four places, **not**
   * because the amount is withheld — `takesLeft` below carries the number. This
   * said "a visible meter would turn practice into a resource to spend
   * carefully — the same reason a student is never shown a count of their own
   * filler words" until 2026-09-25, and neither half survived: the count is
   * shown and so are the fillers.
   *
   * Optional so an older cached plan simply reads as "not out", which is the
   * right default: the server refuses anyway, and the failure mode of guessing
   * wrong here is one wasted recording rather than a locked-out student.
   */
  restToday?: boolean
  /**
   * How many voluntary recordings are left today, and the cap it counts down
   * from. Null when a teacher-set task is open, because assigned work is exempt
   * from the take cap and a number would be wrong rather than merely unhelpful.
   *
   * Shown, now. The old reasoning was that a visible meter would turn practice
   * into a resource to spend carefully; a student who does not know they have
   * two left cannot plan their evening, and finding out by being refused is
   * worse than being told.
   */
  takesLeft?: number | null
  dailyTakes?: number
  /**
   * The plan for tonight (PRD F3): how long the session should take, how long
   * to speak for, and how many skill tools to offer first.
   *
   * A plan, never a gate. Nothing here is enforced and leaving early still
   * counts as showing up.
   */
  session?: { minutes: number; speakSeconds: number; toolCount: number } | null
  /**
   * The skills that decide which tools this student sees first (PRD F6e).
   *
   * The skills, and the name of the thing they are working on.
   *
   * `label` was deliberately absent: the reasoning was that a student may learn
   * nothing about where they are, because a category with your name on it costs
   * somebody their nerve. That distinction survives, but it is between a reading
   * and a badge, not between showing and hiding — "what you are working on" is
   * the plan, and withholding it while showing the per-take reading would be the
   * same concealment in a smaller costume.
   */
  focus?: { toolSkills: string[]; label?: string } | null
  /**
   * The last feed-forward line sent after a class, if there is one.
   *
   * The line only. The dimension it came from stays on the server, because a
   * student who can name the dimension can work back to the level behind it.
   * `aimed` says whether today's warm-up was actually chosen to match it, so
   * the app never claims a connection that is not there.
   */
  nextStep?: { step: string; sentAt: string; aimed: boolean } | null
}

export interface SessionResult {
  sessionId: string
  xp: number
  xpGained: number
  streak: number
  advanced: boolean
  rung: { id: string; title: string; order_index: number } | null
}

// --- the classroom ---------------------------------------------------------
//
// These mirror the payload `class-start` sends. The rubric arrives with the
// session rather than being bundled into the app, so a teacher who opens the
// tool and then loses the network for the next forty minutes still has score
// cards to tap — the whole payload is kept on the device.

export type Dimension = 'composure' | 'intelligibility' | 'structure' | 'voice' | 'idea' | 'engagement'
export type Level = 1 | 2 | 3 | 4
export type Rubric = Partial<Record<Dimension, Level>>

export interface DimensionDef {
  key: Dimension
  label: string
  help: string
  anchors: [string, string, string, string]
  short: [string, string, string, string]
}

export type Readiness = 'ready_whole_class' | 'ready_small_group' | 'building' | 'not_started'

/**
 * Where the teacher's last request has got to.
 *
 * Deliberately four coarse states and nothing finer. "They have practised
 * since" is the whole of what a teacher learns about home practice — never how
 * often, how long, or how it sounded.
 */
export type StepState = 'not_sent' | 'pending' | 'tried' | 'spoke'

export interface RosterStudent {
  student_id: string
  display_name: string
  stage_index: number
  stage_title: string | null
  readiness: Readiness
  last_turn_at: string | null
  /** What this teacher last asked this student to work on, in their own words. */
  last_step?: string | null
  last_step_at?: string | null
  step_state?: StepState | null
}

/**
 * A task that was set, and the recording that answered it.
 *
 * Mirrors the `submitted_tasks` view. `ai_feedback` is deliberately absent: it
 * is written in the second person for the student, and in a teacher's hands the
 * same words read as a report card generated by a machine.
 */
export interface SubmittedTask {
  assignment_id: string
  student_id: string
  display_name: string
  focus: string
  brief: string
  target_seconds: number
  assigned_at: string
  due_at: string | null
  status: 'open' | 'submitted' | 'superseded'
  submitted_at: string | null
  prompt: string | null
  take_id: string | null
  transcript: string | null
  duration_seconds: number | null
  /** Whatever `computeMetrics` stored, including the acoustic sub-object and
   *  the register words, both of which are read by `readMetrics` in ClassPrep. */
  metrics: Record<string, unknown> | null
  /** What the model heard in the audio, which no longer exists. */
  analysis: AudioAnalysis | null
}

/**
 * What the recording sounded like, kept because the recording is not.
 *
 * Produced by the single pass over the audio and stored on the take (PRD §14,
 * F4). Coarse buckets and plain observations — never a score, never a claim
 * about how the student felt, never anything about accent. Those are barred at
 * the point of asking rather than filtered here.
 */
export interface AudioAnalysis {
  pace: 'slow' | 'measured' | 'quick' | 'rushed'
  pauses: 'few' | 'natural' | 'frequent' | 'long'
  volume: 'steady' | 'varies' | 'fades'
  energy: 'flat' | 'some' | 'varied'
  clarity: 'easy' | 'some effort' | 'hard to follow'
  register: 'formal' | 'mixed' | 'casual'
  observations: string[]
  strengths: string[]
  repeated_words: string[]
  /**
   * Whether what they said addressed the brief. Null when there was no brief,
   * and null on every take recorded before the model was told what the brief
   * was. Teacher-facing only, and never a signal — going off the point is a
   * thinking problem, and a student who spoke for ninety seconds about the
   * wrong thing still spoke for ninety seconds.
   */
  on_task?: 'on' | 'partly' | 'off' | null
}

/**
 * What to run in class for one student, and why.
 *
 * The reasoning travels with it on purpose. A recommendation a teacher cannot
 * interrogate is one they will either follow blindly or ignore entirely, and
 * both are worse than no recommendation at all.
 */
export interface ClassRecommendation {
  student_id: string
  display_name: string
  gap: string
  confidence: 'low' | 'fair' | 'good'
  signals: {
    considered?: Array<{ gap: string; weight: number; because: string }>
    practice_takes?: number
    momentum?: 'none' | 'some' | 'strong'
  } | null
  recommended_activity_id: string | null
  activity_title: string | null
  activity_steps: string[] | null
  activity_group_size: number | null
  decided_at: string
}

/**
 * A fortnight of home practice, per student, as one row.
 *
 * Read for what someone is working on, never for whether they did enough of it
 * — see the note on the section that renders it.
 */
export interface PracticeSummary {
  student_id: string
  display_name: string
  takes: number
  assigned_takes: number
  chosen_takes: number
  days_practised: number
  avg_words_per_minute: number | null
  avg_filler_per_minute: number | null
  avg_duration_seconds: number | null
  last_recorded_at: string | null
  /**
   * The English tools — vocabulary, sentence frames, pronunciation — worked
   * rather than recorded. Counted separately because they are practice a
   * student can do on a bus with no privacy, and a day spent on them is a day
   * spent practising: `days_practised` already unions the two.
   *
   * `aimed_tool_visits` is how much of it was on what the app suggested.
   * Reported, never judged — a student picking their own set is not off task.
   */
  tool_visits: number
  tool_items: number
  aimed_tool_visits: number
  last_tool_at: string | null
}

/**
 * One recording, as a teacher may read it.
 *
 * Mirrors the `student_practice` view: every take, whether it answered a task
 * or the student chose it themselves. This is the only place the practice a
 * student did unasked can be read in full, and it exists because that is the
 * best evidence in the system about what they are actually trying to fix.
 *
 * `ai_feedback` is absent here as everywhere on the teacher side — it is
 * written in the second person for the student, and the same words in a
 * teacher's hands read as a machine's report card on them.
 */
export interface StudentPractice {
  take_id: string
  student_id: string
  display_name: string
  was_assigned: boolean
  prompt: string
  transcript: string | null
  duration_seconds: number | null
  metrics: Record<string, unknown> | null
  analysis: AudioAnalysis | null
  recorded_at: string
}

/** One line a teacher sent, and whether anything happened after it. */
export interface StepHistoryRow {
  id: string
  student_id: string
  display_name: string
  step: string
  sent_at: string
  class_date: string
  practised_after: boolean
}

export interface ClassActivity {
  id: string
  title: string
  steps: string[]
  group_size: number | null
  target_skills: string[]
  suits_rungs: number[]
}

/**
 * A small group for today's class.
 *
 * `firstSpeakerId` is a suggestion about who should open, not a label: going
 * first is the hardest slot in the room, and it is handed to whoever is
 * furthest along so everyone else has something to follow.
 */
export interface ClassGroup {
  id: string
  name: string
  studentIds: string[]
  firstSpeakerId: string | null
  /**
   * What this group is working on together, and the exercise chosen for it.
   *
   * Null on a first lesson, and on any class whose recordings have not been
   * evaluated yet — the group is still formed, just on readiness alone.
   * Teacher-facing: it names the work, never the students.
   */
  focus: string | null
  activityId: string | null
}

export interface ClassStart {
  classSession: {
    id: string
    cohortId: string
    cohortName: string
    classDate: string
    status: 'in_progress' | 'published'
  }
  roster: RosterStudent[]
  groups: ClassGroup[]
  groupSize: number
  alreadyScored: Array<{ student_id: string; rubric: Rubric; client_turn_id: string | null }>
  activities: ClassActivity[]
  rubric: { quick: Dimension[]; full: Dimension[]; dimensions: Record<Dimension, DimensionDef> }
}

/** One scored turn, as it sits in the offline queue. */
export interface QueuedTurn {
  clientTurnId: string
  studentId: string
  rubric: Rubric
  note?: string
  /** Which group they spoke to, when the class was split into them. */
  groupId?: string | null
}

export interface SyncResult {
  saved: number
  rejected: Array<{ clientTurnId: string | null; why: string }>
  scoredCount: number
  rosterSize: number
}

export interface TakeFeedback {
  feed_back: string[]
  feed_forward: { step: string; why: string }
}

export interface TakeResult {
  /** Who listened: Gemini, the browser, or the waveform alone. */
  source?: string
  transcript: string
  /** `note` is the reference point a number is read against, where one exists.
   *  The up-only tiles have none, because "more" is the whole reading. */
  shown: Array<{ label: string; value: string; note?: string }>
  /**
   * The evaluator's reading of this recording: what it was about and how much
   * corroboration stood behind the call. Null when the evaluation failed.
   *
   * A reading of the take, not a category the student belongs to. That
   * distinction is the whole of the Kluger & DeNisi line the product now runs
   * on — every measurement of what they did, no label for what they are.
   */
  reading?: { gap: string; label: string; confidence: string | null } | null
  feedback: TakeFeedback | null
  /**
   * One measured, checkable thing about this recording, with something to
   * measure it against — "you were moving at about 190 words a minute; most
   * people follow best around 140".
   *
   * This is the whole of how a student learns where they are. Not the name of
   * the gap, which is a category they would end up believing they belong to,
   * and not the confidence or the reasoning, which is the evaluation raw.
   */
  hint?: string
  /**
   * Whether this recording was kept — 'first' or 'latest' (PRD F7). Never a
   * quality signal: 'first' means earliest, not best.
   */
  milestone?: 'first' | 'latest' | null
  /**
   * Which way their own numbers have been moving lately.
   *
   * Used to choose the *tone* of the screen and never rendered as a word. A
   * student on a bad run gets warmer wording and a smaller next step, not a
   * smaller amount of truth, and never a sentence telling them they have got
   * worse.
   */
  direction?: 'up' | 'steady' | 'down'
  /**
   * Whether this recording closed the open task. Says nothing about how it
   * went: what the recording produced on the other side is never the student's
   * to read, and a "done" that carried a quality signal would be a grade.
   */
  taskDone?: boolean
}

/**
 * Put the recording in the student's own folder in private storage.
 *
 * The first path segment is the user id, which is what the storage policy
 * checks — so a client cannot write anywhere but its own folder even if it
 * tries.
 */
export async function uploadTake(userId: string, blob: Blob): Promise<string> {
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'
  const path = `${userId}/${Date.now()}/take.${ext}`
  const { error } = await supabase.storage
    .from('takes')
    .upload(path, blob, { contentType: blob.type || 'audio/webm', upsert: false })
  if (error) throw error
  return path
}

export const api = {
  processTake: (body: {
    audioPath: string
    sessionId?: string
    promptId?: string
    promptText?: string
    rungTitle?: string
    durationSeconds: number
    /**
     * How long they were ASKED to speak, which is not how long they did.
     *
     * Sent so the model reading the audio knows what the recording was meant to
     * be: four seconds of silence is most of a fifteen-second task and a
     * rounding error in a three-minute one, and "long pauses" means nothing
     * without that. An assignment's own target wins server-side; this covers
     * free practice, which has no assignment and is most of what gets recorded.
     */
    targetSeconds?: number
    /**
     * The task this answers, when there is one. Checked server-side against
     * the student's own open assignment rather than believed — see
     * takes-process. Free practice simply omits it.
     */
    assignmentId?: string
    /**
     * What the waveform said — pauses, volume steadiness, pitch movement —
     * measured in the browser because the phone is already holding the audio
     * (PRD §21). The server clamps it and discards anything that could not
     * describe the recording it transcribed, so this is a claim rather than a
     * measurement, and it steers coaching only. Omitted whenever the analysis
     * could not run, which is ordinary.
     */
    acoustics?: Acoustics | null
  }) => callFunction<TakeResult>('takes-process', body),

  recordWillingness: (answers: number[]) =>
    callFunction<{ score: number; previous: number | null; direction: string }>(
      'willingness-record',
      { answers },
    ),

  nextSession: () => callFunction<SessionPlan>('session-next'),

  completeSession: (body: {
    rungId: string
    promptId?: string
    reframe?: unknown
    reflection?: string | null
  }) => callFunction<SessionResult>('sessions-complete', body),

  createCohort: (name: string) => callFunction<Cohort>('cohorts-create', { name }),

  startClass: (
    cohortId: string,
    opts: { regroup?: boolean; groupSize?: number; reopen?: boolean } = {},
  ) =>
    callFunction<ClassStart>('class-start', { cohortId, ...opts }),

  syncTurns: (classSessionId: string, turns: QueuedTurn[]) =>
    callFunction<SyncResult>('turns-sync', { classSessionId, turns }),

  publishClass: (classSessionId: string) =>
    callFunction<{ published: boolean; students: number; advanced: number; unscored: string[] }>(
      'class-publish',
      { classSessionId },
    ),

  consent: (accepted: boolean, locale = 'en') =>
    callFunction<{ consentGivenAt: string | null }>('consent', { accepted, locale }),

  joinCohort: (inviteCode: string) =>
    callFunction<{ cohortId: string; cohortName: string }>('cohorts-join', { inviteCode }),

  scoreAssessment: (kind: AssessmentKind, answers: number[]) =>
    callFunction<ScoreResult>('assessments-score', { kind, answers }),
}

/** Turn any thrown error into something worth showing a person. */
export function messageFor(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const m = String((err as { message: unknown }).message)

    // A dropped connection has several spellings depending on the browser and
    // on which layer gave up. They all mean the same thing to a student.
    if (/failed to fetch|failed to send a request|networkerror|network error|load failed/i.test(m)) {
      return 'You appear to be offline. Check your connection and try again.'
    }

    // Anything naming our plumbing is a message we wrote for ourselves, and a
    // student reading "Edge Function" learns nothing except that something
    // here is broken in a way they cannot act on.
    if (/edge function|supabase|postgrest|jwt|fetch/i.test(m)) {
      return 'Something went wrong. Please try again.'
    }

    return m
  }
  return 'Something went wrong. Please try again.'
}
