/**
 * Spacing and progression — the pure logic behind PRD Rule 2.
 *
 * Kept free of database calls so it can be tested directly. The endpoints do
 * the fetching; this decides.
 */

/**
 * Days until a prompt is worth speaking again.
 *
 * Expanding intervals: each successful repetition pushes the next one further
 * out. This is the spacing effect applied to a speech rather than a flashcard —
 * distributed practice beats massed practice across large meta-analyses, and
 * the whole point of Rule 2 is that returning to an old prompt is worth more
 * than being handed a new one.
 *
 * Capped at 30 days because a beta runs for weeks, not years; an interval
 * longer than the study would mean the repetition never happens.
 */
export function nextIntervalDays(reps: number): number {
  const ladder = [1, 3, 7, 14, 30]
  return ladder[Math.min(Math.max(reps, 1), ladder.length) - 1]
}

export interface UnlockRule {
  min_reps_on_prev?: number
  min_sessions?: number
}

/**
 * Whether a student has done enough to move up.
 *
 * Deliberately conservative. A rung reached too early is a failure experience,
 * and failure is the opposite of what builds self-efficacy — mastery comes from
 * succeeding at something that felt hard, not from being thrown at something
 * that was too hard.
 */
export function canAdvance(
  repsOnCurrentRung: number,
  totalCompletedSessions: number,
  rule: UnlockRule | null | undefined,
): boolean {
  const minReps = rule?.min_reps_on_prev ?? 0
  const minSessions = rule?.min_sessions ?? 0
  return repsOnCurrentRung >= minReps && totalCompletedSessions >= minSessions
}

export interface SchedulableePrompt {
  id: string
  level: number
}

export interface ScheduleEntry {
  prompt_id: string
  due_at: string
  reps: number
}

export type PromptChoice = {
  promptId: string
  /** Why this one, so the decision is inspectable rather than mysterious. */
  reason: 'due_repeat' | 'at_level' | 'new_for_variety'
}

/**
 * Pick what the student speaks about next.
 *
 * Order matters and is the product thesis in three lines: a repetition that is
 * due beats anything new, and only when nothing is due do we reach for
 * unspoken material. Deterministic given the same inputs apart from the final
 * tie-break, so behaviour is debuggable.
 */
export function choosePrompt(
  candidates: SchedulableePrompt[],
  schedule: ScheduleEntry[],
  now: Date,
  rand: () => number = Math.random,
): PromptChoice | null {
  if (candidates.length === 0) return null

  const byId = new Map(candidates.map((p) => [p.id, p]))
  const scheduled = new Map(schedule.map((s) => [s.prompt_id, s]))

  // 1. A repeat that has come due — the whole point of Rule 2.
  const due = schedule
    .filter((s) => byId.has(s.prompt_id) && new Date(s.due_at) <= now)
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime())
  if (due.length > 0) return { promptId: due[0].prompt_id, reason: 'due_repeat' }

  // 2. Something at this level they have not spoken yet.
  const unspoken = candidates.filter((p) => !scheduled.has(p.id))
  if (unspoken.length > 0) {
    return { promptId: unspoken[Math.floor(rand() * unspoken.length)].id, reason: 'at_level' }
  }

  // 3. Everything at this level is spoken and nothing is due. Take whichever is
  // closest to due rather than repeating the freshest one.
  const soonest = [...schedule]
    .filter((s) => byId.has(s.prompt_id))
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime())
  if (soonest.length > 0) return { promptId: soonest[0].prompt_id, reason: 'new_for_variety' }

  return { promptId: candidates[0].id, reason: 'at_level' }
}

/**
 * XP for finishing a session.
 *
 * Effort only, never quality (Rule 1 / PRD F9). A student who struggles through
 * a session earns exactly what a fluent one does, because what is being
 * rewarded is turning up.
 */
export const XP_PER_SESSION = 20

/** Consecutive-day streak from the last active date. */
export function nextStreak(
  lastActiveDate: string | null,
  streak: number,
  today: Date,
): { streak: number; changed: boolean } {
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const todayStr = iso(today)
  if (lastActiveDate === todayStr) return { streak, changed: false }

  const yesterday = new Date(today.getTime() - 86_400_000)
  const continued = lastActiveDate === iso(yesterday)
  return { streak: continued ? streak + 1 : 1, changed: true }
}

/**
 * How long tonight's session should plan for, in minutes (PRD F3).
 *
 * Two inputs answering two different questions, and keeping them separate is
 * the whole design. The **rung** says how much this student can be asked to
 * carry — the same graded-exposure logic that governs audience size governs
 * endurance, and a student on the first rung is not short of time, they are
 * short of nerve. **Momentum** says how much they will actually do. Rung sets
 * the band; momentum moves them inside it.
 *
 * The numbers are deliberately unimpressive. Five minutes is a session someone
 * frightened of speaking can decide to do on a bad evening, and fifteen is
 * about as much focused speaking practice as anyone does voluntarily. A
 * product that asked for thirty would get zero.
 */
export type Momentum = 'none' | 'some' | 'strong'

const BUDGET: Record<'early' | 'middle' | 'top', Record<Momentum, number>> = {
  early: { none: 5, some: 6, strong: 8 },
  middle: { none: 7, some: 9, strong: 11 },
  top: { none: 9, some: 12, strong: 15 },
}

export function sessionBudgetMinutes(rungIndex: number, momentum: Momentum): number {
  const band = rungIndex >= 4 ? 'top' : rungIndex === 3 ? 'middle' : 'early'
  return BUDGET[band][momentum]
}

/**
 * The rungs of session length, in order.
 *
 * Only used to answer "is this one step or three", which is the only reason a
 * ladder is needed at all.
 */
const BUDGET_STEPS = [5, 6, 7, 8, 9, 11, 12, 15]

/**
 * Move towards the target, one step at a time.
 *
 * A student who practised hard for a week must not open the app to find it has
 * doubled on them — that reads as the product responding to effort by asking
 * for more, which is how someone decides to stop. Growth is earned quickly and
 * spent slowly.
 *
 * Shrinking is not rationed the same way. When someone is struggling, the
 * session should get out of their way immediately rather than over three more
 * evenings of asking too much.
 */
export function stepTowardsBudget(previous: number | null, target: number): number {
  if (previous === null || !BUDGET_STEPS.includes(previous)) return target
  if (target <= previous) return target

  const at = BUDGET_STEPS.indexOf(previous)
  return BUDGET_STEPS[Math.min(at + 1, BUDGET_STEPS.length - 1)]
}

/**
 * How long to ask them to speak for, in seconds.
 *
 * Same two inputs, same division of labour: the rung sets what is survivable
 * and momentum stretches it. Capped at 90 because that is the recording limit
 * (PRD F4), and floored at 30 because pace and pauses cannot be measured from
 * much less — a task shorter than that would produce a recording nothing could
 * be learned from, which wastes the student's nerve.
 */
const SPEAK_BASE = [30, 35, 45, 55, 60]
const SPEAK_BONUS: Record<Momentum, number> = { none: 0, some: 10, strong: 25 }

export function speakSecondsFor(rungIndex: number, momentum: Momentum): number {
  const base = SPEAK_BASE[Math.min(Math.max(rungIndex, 1), SPEAK_BASE.length) - 1]
  return Math.min(90, base + SPEAK_BONUS[momentum])
}

/**
 * How many curated tools to offer before speaking (PRD F3 step 4).
 *
 * This is where the extra minutes actually go as a session grows. The gaps the
 * loop finds are mostly skill gaps — a narrow vocabulary, no ready sentence
 * openings, words that belong in a different room — and a skill gap closes
 * with practice rather than with more exposure. More ceremony would not help
 * anybody, so the number of calming steps stays fixed and this is what moves.
 */
export function toolCountFor(budgetMinutes: number): number {
  if (budgetMinutes >= 12) return 3
  if (budgetMinutes >= 8) return 2
  return 1
}

/**
 * How long between re-measurements of an anxiety scale (PRD F7, §8).
 *
 * Twenty-one days, and both ends of that number are load-bearing.
 *
 * Too rare and the beta ends with two readings — a before and an after, which
 * is a claim about a term rather than a picture of a change. Three points per
 * scale across twelve weeks is a trend, and a trend is what this product is
 * actually trying to demonstrate.
 *
 * Too often and the measurement becomes the intervention. Repeatedly asking
 * somebody to rate how frightened they are is an instruction to attend to how
 * frightened they are, and self-focused attention is the mechanism that makes
 * speaking anxiety worse while it is happening. A scale offered every week
 * would be teaching the thing it is trying to measure.
 */
const REMEASURE_DAYS = 21

export interface AssessmentReading {
  kind: string
  taken_at: string
}

/**
 * Which scale, if any, is worth asking for again.
 *
 * Returns the kind whose most recent reading is oldest, once that reading is
 * older than the interval — which alternates them naturally, because taking
 * one makes the other the oldest. So each individual scale comes round about
 * every six weeks while the student is interrupted only every three.
 *
 * **Null while any scale has never been taken.** A missing baseline is
 * onboarding's job, and this must never be the thing that decides a student
 * owes a first questionnaire — that path blocks the app, and this one must
 * never block anything.
 *
 * `kinds` is passed in rather than imported so this stays a pure function with
 * no opinion about which instruments the product ships this term.
 */
export function assessmentDue(
  kinds: string[],
  history: AssessmentReading[],
  now: Date,
): string | null {
  if (kinds.length === 0) return null

  const latest = new Map<string, number>()
  for (const row of history) {
    const at = new Date(row.taken_at).getTime()
    if (!Number.isFinite(at)) continue
    if (at > (latest.get(row.kind) ?? -Infinity)) latest.set(row.kind, at)
  }

  // Any scale with no reading at all means the baselines are not finished.
  if (kinds.some((k) => !latest.has(k))) return null

  // The interval governs how often the STUDENT is interrupted, not how often
  // each scale is read. Without this, answering one scale makes the other
  // instantly due — thirty-four Likert items in one sitting, which is how you
  // get straight-lined answers and a reading worse than none. Each scale
  // therefore comes round about every six weeks while the student is asked
  // every three.
  const newest = Math.max(...latest.values())
  if (now.getTime() - newest <= REMEASURE_DAYS * 86_400_000) return null

  // Oldest first; ties break on the order the kinds were given, so the same
  // student is not offered a different scale each time the page reloads.
  const oldest = [...kinds].sort((a, b) => (latest.get(a) ?? 0) - (latest.get(b) ?? 0))[0]
  const age = now.getTime() - (latest.get(oldest) ?? 0)

  return age > REMEASURE_DAYS * 86_400_000 ? oldest : null
}
