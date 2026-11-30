/**
 * What this student most needs to work on, and what to run to work on it.
 *
 * This is the hinge of the loop. Everything upstream produces evidence — a
 * recorded task with a transcript and its metrics, and a teacher's rubric from
 * watching them in the room — and everything downstream is a decision: which
 * exercise the class should run for them, and what their next task should be.
 *
 * ── What counts as evidence ────────────────────────────────────────────────
 *
 * Three things, and all of them are observations rather than inferences:
 *
 *   - **The submission.** How fast they spoke, how long for, how much they
 *     said, and how often they reached for a filler. Measured from a real
 *     recording of a real task.
 *   - **The rubric.** What a teacher watched happen, on behaviourally anchored
 *     levels, in a real room with an audience.
 *   - **Practice they chose to do.** Recordings nobody asked for. Weakest per
 *     recording and strongest in aggregate: one is a bad morning, but the same
 *     thing across six is what this student actually does when relaxed.
 *
 * There is deliberately nothing here about anxiety scores, willingness, or
 * personality. Those are a support signal and a self-report; turning either
 * into an instruction about what to practise would convert help into
 * surveillance, and the readiness rules already say so.
 *
 * ── Why voluntary practice is evidence and not compliance ──────────────────
 *
 * It is only ever read for what it shows about someone's speaking, never for
 * whether they did enough of it. `momentum` below is the one place effort is
 * represented, it is deliberately three coarse words rather than a count, and
 * it cannot change WHAT a student is asked to work on — only how big a step
 * they are asked to take next. A student who practised nothing gets the same
 * gap named, at a gentler size. The moment this file starts producing "they
 * only did two" the loop has become a homework tracker.
 *
 * ── Why a teacher's judgement outranks a measurement ───────────────────────
 *
 * When both are present the rubric wins ties. A metric is a fact about one
 * recording made alone in a bedroom; a rubric level is a trained adult watching
 * someone speak in the room that actually frightens them. The measurement is
 * more precise and the observation is more valid, and where they disagree it is
 * usually because speaking to a phone and speaking to forty people are not the
 * same act. That is the whole reason the class half of this product exists.
 *
 * ── Why the thresholds are wide ────────────────────────────────────────────
 *
 * Every band below is deliberately generous, because the cost of the two
 * mistakes is not symmetrical. Telling a student to slow down when they were
 * speaking fine wastes a week and teaches them to distrust the advice. Missing
 * a genuinely fast speaker for one more cycle costs almost nothing — the next
 * submission will say the same thing, and `confidence` records how much is
 * behind the call so nothing acts as though one recording settled it.
 */

import type { Dimension, Rubric } from './rubric.ts'
import { speakSecondsFor } from './scheduling.ts'
import { PRACTICE_TESTED } from './practice.ts'

/**
 * The gaps this product can name and act on.
 *
 * Each one has to be three things at once, or it does not belong here: visible
 * in the evidence, addressable by an activity in the content, and sayable to a
 * student without it landing as a character judgement.
 */
export type Gap =
  | 'pace'
  | 'fluency'
  | 'length'
  | 'structure'
  | 'composure'
  | 'clarity'
  | 'audience'
  // The four below became possible when we started measuring the audio rather
  // than only the transcript (PRD §21). Every one of them is something a
  // listener feels immediately and a word count cannot see.
  | 'flow'
  | 'expression'
  | 'volume'
  | 'register'

export type Confidence = 'low' | 'fair' | 'good'

/**
 * Whether the thing they have been working on is actually shifting.
 *
 * The judgement a teacher makes without thinking about it and the system
 * could not make at all: has this moved? If it has, stop drilling something
 * they have fixed. If it has not, after three tries the wording is the problem
 * rather than the subject, and saying the same sentence a fourth time is not
 * persistence.
 */
export type Trajectory = 'improving' | 'stalled' | 'unknown'

export interface SubmissionSignals {
  words_per_minute?: number
  /** Hesitation markers per minute. */
  filler_per_minute?: number
  /** Register markers per minute — a different problem with a different fix. */
  register_per_minute?: number
  duration_seconds?: number
  word_count?: number
  /** How long the task asked for, so "short" means short *of the ask*. */
  target_seconds?: number

  // --- from the waveform, and absent whenever the analysis could not run ----
  //
  // Every one of these is optional and every reader below treats a missing
  // value as "we did not hear enough" rather than as a zero. An old take, a
  // browser that could not decode, a payload the server refused: all of them
  // arrive here as absence, and absence must never read as a problem.
  longest_pause_seconds?: number
  pause_ratio?: number
  pause_count?: number
  volume_consistency?: number
  /** Spread of pitch in semitones. Zero means unmeasured, not flat. */
  pitch_variation_semitones?: number
}

/**
 * What the model heard in the audio, in the buckets it reports them.
 *
 * Declared here rather than imported from `gemini.ts` deliberately: that file
 * reads the API key at module load, and this one has to stay importable by a
 * plain unit test with no Deno around it. Loose strings so the caller's
 * literal unions assign without a cast, and so an unexpected value is
 * something this file ignores rather than something that breaks it.
 */
export interface DeliveryRead {
  pace?: string
  pauses?: string
  volume?: string
  energy?: string
  clarity?: string
  register?: string
  /** Whether the words had a shape. Absent on every take recorded before
   *  2026-09-09, and absence must stay absence. */
  structure?: string
  observations?: string[]
}

export interface Signal {
  gap: Gap
  /** 0–1. How far outside comfortable this is; ties break on this. */
  weight: number
  /** Plain English, for the teacher. Never shown to a student. */
  because: string
}

/**
 * How much this student has been speaking lately, in the only vocabulary the
 * product is willing to use for effort.
 *
 * Three words, no number, and it never selects the gap — see the header. It
 * exists so the next task can be the right SIZE: someone recording most days
 * can be stretched, someone who has recorded nothing needs a task small enough
 * to actually start.
 */
export type Momentum = 'none' | 'some' | 'strong'

/**
 * How strong a runner-up has to be before it is worth working at the side.
 *
 * Below this it is noise, and offering a tool for it would spend the one thing
 * a student has least of — the will to open the app — on something that is
 * probably not there.
 */
export const SECONDARY_FLOOR = 0.3

/** At most this many, because the point is a focus with company, not a list. */
export const MAX_SECONDARY = 2

export interface Evaluation {
  gap: Gap
  confidence: Confidence
  momentum: Momentum
  /** How many cycles running this has been the focus, this one included. */
  attempt: number
  /** What the last focus was doing, which is why this one was chosen. */
  trajectory: Trajectory
  signals: {
    considered: Signal[]
    /** What the numbers said, kept whole so a later change can re-read them. */
    submission: SubmissionSignals | null
    rubric: Rubric | null
    /** How many self-chosen recordings were read, for explaining the call. */
    practice_takes: number
  }
  /** The activity-facing skill `gap` collapses onto. */
  skill: string
  /**
   * The next one or two gaps down, above `SECONDARY_FLOOR`.
   *
   * The single `gap` is right for exactly one thing — what the student is
   * *told*. One label, one brief: somebody handed three things to work on works
   * on none, and that is PRD F7.
   *
   * It was wrong for everything else. The ranking was computed on every
   * evaluation and then discarded, so the tools offered, the prompt chosen and
   * the activity a teacher runs were all built for the winner alone, even where
   * they could have served two at no cost to anybody. The shelf a student sees
   * can cover two skills. An activity's `target_skills` is an array. A teacher
   * reading the reasoning wants the ranking, not the winner.
   *
   * So: the student's experience is unchanged, and everything downstream gets
   * to be less narrow.
   */
  secondary: Gap[]
  /**
   * What is probably *behind* the gap, when two independent sources let us say.
   *
   * Null almost always, and that is correct: it takes a teacher's composure
   * mark AND a recording showing one of `NERVE_SYMPTOMS` before there is
   * anything to claim. It changes no gap on its own — it changes which tools
   * the student is handed, because the same hesitation wants breathing when it
   * is fear and wants words when it is not.
   */
  cause: Cause
}

/**
 * Comfortable speaking pace, in words per minute.
 *
 * A comfortable prepared talk sits around 130–150; conversation runs much
 * faster than people assume (Tauroza & Allison measured British English
 * conversation at 210 w.p.m., and a 2020 replication at 222), which is why a
 * "conversational" reference point would be far too quick to aim a student at.
 *
 * `PACE_FAST` sits just past the top of that band, with a few words of room for
 * measurement noise rather than flagging somebody at 151. `PACE_VERY_FAST` is
 * Tauroza & Allison's ceiling for their lecture category (Table 8: above 185 is
 * "faster than normal"), which is the same L2-paced cell the whole band is
 * calibrated against — a real anchor rather than a round number.
 *
 * These are set close to the band on purpose. Naming the same gap often is not
 * a problem to design around here: a student who keeps coming up fast should
 * keep being told so, and a gap that stops closing is dealt with by exercises
 * in class, not by the app going quiet about it. The teacher is not starved
 * either way — `readSubmission` returns every signal it finds, not only the
 * one the student is shown.
 *
 * The band is wide on the slow side on purpose: an L2 speaker below 110 is
 * usually thinking, not failing, and the product has no business telling
 * somebody to hurry up. Only the fast end is acted on, because fast is the one
 * that costs a listener.
 */
const PACE_FAST = 155
const PACE_VERY_FAST = 185

/**
 * Fillers per minute worth naming.
 *
 * Everyone says "um". Spontaneous speech runs a few per minute and always has.
 * This threshold is set where it starts to cost the listener rather than where
 * it becomes noticeable, because the alternative is teaching students to be
 * frightened of their own hesitations — which produces more of them.
 */
const FILLERS_NOTABLE = 8

/**
 * A silence long enough that a listener has stopped waiting.
 *
 * Well above the pause a student is *taught* to take — the two-second pause is
 * a drill in this product, and a tool that then flagged it would be arguing
 * with its own content. Four seconds is where an audience starts wondering
 * whether something has gone wrong.
 */
const PAUSE_LONG = 4
const PAUSE_NOTABLE = 2.5

/** More than half the recording spent in silence, in several separate stops,
 *  is a delivery that never gets going rather than one careful pause. */
const PAUSE_SHARE_HALTING = 0.55
const PAUSE_STOPS_HALTING = 3

/**
 * Pitch spread, in semitones, below which a delivery reads as flat.
 *
 * Ordinary engaged speech moves several semitones across a sentence. Under
 * about one and a half it is one note, which is the single most reliable way
 * to lose a room while saying everything correctly. Zero means the tracker
 * found no voice at all, and is never read as flat.
 */
const MONOTONE_FLAT = 1.5
const MONOTONE_NARROW = 2.5

/** Below this, the speaker is not holding a level — most often fading away at
 *  the end of every sentence, which is where the meaning usually is. */
const VOLUME_UNEVEN = 0.35

/**
 * Register markers per minute worth naming.
 *
 * Weighted deliberately below every other single-recording signal, so it only
 * becomes the focus area when nothing else is competing or when it recurs
 * across their own practice. One "yaar" is a person talking; a habit of them
 * in a prepared talk is a thing worth knowing before an interview.
 */
const REGISTER_FREQUENT = 4
const REGISTER_NOTABLE = 2

/** Which rubric dimension speaks to which gap. */
const DIMENSION_GAP: Record<Dimension, Gap> = {
  composure: 'composure',
  intelligibility: 'clarity',
  structure: 'structure',
  voice: 'audience',
  idea: 'structure',
  engagement: 'audience',
}

/** Which activity skill addresses which gap. */
const GAP_SKILL: Record<Gap, string> = {
  pace: 'clarity',
  fluency: 'fluency',
  length: 'fluency',
  structure: 'structure',
  composure: 'composure',
  clarity: 'clarity',
  audience: 'audience',
  flow: 'fluency',
  expression: 'audience',
  volume: 'clarity',
  register: 'clarity',
}

/**
 * Which self-practice tools to put in front of this student (PRD F6e).
 *
 * Separate from `GAP_SKILL` because they answer different questions. An
 * activity is chosen for what a *room* can do about a gap; a tool is chosen
 * for what a student can do about it alone on a phone, and the two rarely land
 * on the same word. Ordered — the first is what the session offers when it has
 * room for only one.
 */
const GAP_TOOLS: Record<Gap, string[]> = {
  pace: ['pace', 'pause'],
  fluency: ['pause', 'pace'],
  length: ['structure', 'vocabulary'],
  structure: ['structure'],
  composure: ['composure', 'pause'],
  clarity: ['clarity', 'pace'],
  audience: ['expression', 'volume'],
  flow: ['pause', 'structure'],
  expression: ['expression', 'volume'],
  volume: ['volume', 'composure'],
  register: ['register', 'vocabulary'],
}

export function toolSkillsFor(gap: Gap): string[] {
  return GAP_TOOLS[gap] ?? []
}

/**
 * The skills to put on a student's shelf: the focus, then its company.
 *
 * Ordered, and the order is load-bearing — `EnglishTools` ranks the shelves by
 * where their skill sits in this list, so the focus's own tools come first and
 * a secondary gap's tools appear below rather than instead. Only the *lead*
 * tool of each secondary is taken: a shelf for every gap is a Practise tab with
 * no shape, which is the thing curation exists to prevent.
 */
export function toolSkillsForFocus(gap: Gap, secondary: Gap[] = [], cause: Cause = null): string[] {
  const out = [...toolSkillsFor(gap)]

  /**
   * Words first when the hesitating student is not a frightened one.
   *
   * `GAP_TOOLS` maps a gap to tools on the assumption that the gap is the whole
   * story, so `fluency` leads with `pause` — the right answer when the
   * hesitation is nerves, because a chosen pause replaces a filled one. It is
   * the wrong answer when a teacher has watched this student and seen no
   * nerves at all, because then the pause is not a habit to replace, it is time
   * spent looking for a word that has not arrived. Leading with vocabulary puts
   * the shelf that supplies words at the top instead, and `pause` stays second
   * rather than being taken away.
   */
  if (cause === 'retrieval' && !out.includes('vocabulary')) out.unshift('vocabulary')

  for (const other of secondary) {
    const lead = toolSkillsFor(other)[0]
    if (lead && !out.includes(lead)) out.push(lead)
  }
  return out
}

/**
 * What this gap is called when the student is told about it (PRD F7).
 *
 * Every one is a thing to work on, never a thing they are. "Getting started"
 * is a task; "composure" is a personality trait, and one of those can be
 * practised on a Tuesday evening.
 *
 * The label is all a student ever sees of an evaluation. The confidence, the
 * ranked signals, the rubric levels and the history stay server-side — naming
 * a plan is not showing a verdict.
 */
const GAP_LABEL: Record<Gap, string> = {
  pace: 'Pace',
  fluency: 'Filler words',
  length: 'Speaking for longer',
  structure: 'Structure',
  composure: 'Getting started',
  clarity: 'Being easy to follow',
  audience: 'Speaking to people',
  flow: 'Keeping the thread',
  expression: 'Expression',
  volume: 'Being heard',
  register: 'Formal English',
}

export function labelFor(gap: Gap): string {
  return GAP_LABEL[gap] ?? 'Speaking'
}

/**
 * What a student can do in the next sixty seconds, while the recording is
 * still in their hand.
 *
 * The companion to `BRIEF`, and the two are split by **time horizon**. `BRIEF`
 * is a *next time* instruction and belongs to the task; this is a *right now*
 * one and belongs to the screen a student reaches thirty seconds after they
 * stop speaking.
 *
 * The distinction is the whole point. A student's next recording is days away
 * — the spacing schedule makes it so, deliberately — so "next time, when you
 * feel an um coming, close your mouth and wait" is a promise about a day that
 * has not happened yet, handed over at the one moment when the audio still
 * exists and the experience is still in their ear. That moment was being spent
 * on a promise.
 *
 * Every line therefore starts from playing it back, which is why the feedback
 * screen now carries a player. Each pairs with its `BRIEF` entry as **listen,
 * then do**, and no pair says the same thing twice.
 *
 * `composure` and `audience` are teacher-detected — nothing in a solo phone
 * recording proposes them — so those two are written to work without an anchor
 * in the audio to point at.
 *
 * Passed to the student verbatim. The model is never asked to compose one, and
 * having nothing to invent is a stronger guarantee than instructing it not to.
 */
const LISTEN_NOW: Record<Gap, string> = {
  pace: 'Play it back and find the sentence that mattered most. Notice how long you gave it.',
  fluency: 'Play it back and listen for the small words you reach for while you think. You will hear them.',
  length: 'Play back the last ten seconds. Notice whether you finished, or ran out.',
  structure: 'Play it back, then say in one sentence what it was about. If that is hard, the shape is the thing.',
  composure: 'Play back your first ten seconds. That is the part worth having ready.',
  clarity: 'Play it back and notice where one sentence runs into the next.',
  audience: 'Play it back once as the person listening, not the person who spoke.',
  flow: 'Play it back and find the longest quiet moment. Notice what you were reaching for.',
  expression: 'Play it back and listen for where your voice moves, and where it stays level.',
  volume: 'Play back one sentence and listen to how it ends against how it starts.',
  register: 'Play it back and listen for the words you would use with friends. Nothing wrong with them — they belong in a different room.',
}

/** The line for this gap, verbatim. */
export function listenNowFor(gap: Gap): string {
  return LISTEN_NOW[gap] ?? LISTEN_NOW.length
}

/**
 * What a student is asked to do about each gap, at home, in one line.
 *
 * Same rules as every other line a student reads: concrete enough to act on
 * before the next lesson, small enough to believe, no level, no comparison, and
 * no mention of who decided it. It is their task, not somebody's verdict.
 *
 * This is the *next time* half of the pair. See `LISTEN_NOW` above for the
 * right-now half, and why the two are separate.
 */
const BRIEF: Record<Gap, string> = {
  pace: 'This time, say it slower than feels natural — especially the sentence that matters most. Give the important part more time than the rest.',
  fluency: 'This time, when you lose your thread, pause instead of filling it. A silence you choose sounds certain; a filled one sounds unsure.',
  length: 'This time, keep going for the whole time — add one example of something that actually happened to you when you run out.',
  structure: 'This time, decide two things to say before you start, and say them in that order. Two is enough to hold on to.',
  composure: 'This time, have your first sentence ready word for word before you begin. Starting is the hardest part, so take it off the table.',
  clarity: 'This time, put a small pause at the end of each sentence instead of running them together. Most of being understood is spacing.',
  audience: 'This time, say it as if to one person sitting across from you, and look up at the end of each sentence.',
  flow: 'This time, when you lose the thread, start the next sentence anyway. A short plain sentence keeps someone with you; a long silence loses them.',
  expression: 'This time, pick the two words that matter most and let your voice lift on them. Say it flat once, then again with the lift, and keep the second one.',
  volume: 'This time, finish each sentence as strongly as you start it. Most of being heard is not fading away at the end.',
  register: 'This time, say it as if to someone you have just met and want to impress. Same story, same you \u2014 the words you would pick with friends swapped for the ones you would pick in an interview.',
}

/**
 * A second way of asking for the same thing.
 *
 * Used when a student has been on the same focus for three cycles and it has
 * not moved (see `Trajectory`). The subject does not change — the evidence
 * still says what it says — but the angle does, because a student who has read
 * "say it slower than feels natural" three times has stopped reading it.
 *
 * Every one of these asks for the same underlying change through a different
 * door: a mechanical trick instead of an intention, a different thing to
 * picture, a phrase to have ready. If the first framing were the only good one
 * there would be no point having a second.
 */
const BRIEF_AGAIN: Record<Gap, string> = {
  pace: 'This time, put a full stop into your voice at the end of every sentence, and count one before you start the next. Same words, more room around them.',
  fluency: 'This time, decide the three words you want to finish on before you start. Knowing where you are heading leaves much less to fill.',
  length: 'This time, plan two things to say instead of one, and treat the second as the real answer. Running out usually means starting with too little.',
  structure: 'This time, say "first" out loud before your first point and "the other thing is" before your second. The words themselves hold the shape so you do not have to.',
  composure: 'This time, start in the middle. Say the most interesting part first and let the rest follow — openings are the hardest place to begin.',
  clarity: 'This time, make every sentence shorter than you want to. Two short ones land better than one long one somebody has to untangle.',
  audience: 'This time, ask a question out loud in the middle, as though someone were there to answer it. It changes who you are talking to.',
  flow: 'This time, have one phrase ready to cross a gap with — "the other thing is" works. A bridge you have prepared is usually all it takes.',
  expression: 'This time, say it as if you were telling a friend something genuinely surprising. The surprise does the work your voice needs to do.',
  volume: 'This time, picture the person listening at the back of the room rather than beside you, and aim the ends of your sentences at them.',
  register: 'This time, pick two words you would only use with friends, and decide before you start what you would say instead in an interview.',
}

export function briefFor(gap: Gap, attempt = 1): string {
  return attempt >= REWORD_AFTER ? BRIEF_AGAIN[gap] : BRIEF[gap]
}

/**
 * The cycle on which the wording changes.
 *
 * Third time on the same focus. Two attempts at one phrasing is persistence;
 * three is the product not noticing that it is being ignored.
 */
const REWORD_AFTER = 3

/**
 * How long the next task should ask for, in seconds.
 *
 * This is the only thing `momentum` is allowed to change, and it is the right
 * thing: the gap says what to work on, and how much someone has been speaking
 * lately says how much they can be asked for without it going undone. Asking a
 * student who has recorded nothing this fortnight for a minute is how a task
 * becomes something to avoid rather than something to do.
 *
 * Thirty seconds at the bottom because it is short enough to start and long
 * enough that pace and fillers can actually be measured from it.
 *
 * The rung is the other input, and it belongs to `scheduling.ts` along with
 * the session budget — the two grow together, and splitting them across two
 * files is how they would drift apart.
 */
export function targetSecondsFor(momentum: Momentum, rungIndex = 1): number {
  return speakSecondsFor(rungIndex, momentum)
}

/** The whole of the next task: what to say, and how long for. */
export function taskFor(
  evaluation: Pick<Evaluation, 'gap' | 'momentum'> & { attempt?: number },
  rungIndex = 1,
): {
  focus: Gap
  brief: string
  targetSeconds: number
} {
  return {
    focus: evaluation.gap,
    brief: briefFor(evaluation.gap, evaluation.attempt ?? 1),
    targetSeconds: targetSecondsFor(evaluation.momentum, rungIndex),
  }
}

/**
 * Which prompts suit working on this.
 *
 * Curated repetition, not blind repetition (PRD Rule 2 as it now stands): a
 * due repeat still beats new material, but among the repeats, one whose
 * subject gives them something to practise ON beats one that does not. A
 * student working on structure needs something with parts to order; handing
 * them "describe a meal you enjoyed" wastes the cycle however due it is.
 *
 * An empty list means anything will do, which is the honest answer for the
 * gaps that are about delivery rather than content.
 */
const GAP_PROMPT_TAGS: Record<Gap, string[]> = {
  pace: [],
  fluency: ['personal', 'reflective'],
  length: ['narrative', 'descriptive'],
  structure: ['structure', 'explanatory', 'argument'],
  composure: ['confidence', 'personal'],
  clarity: ['explanatory', 'descriptive'],
  audience: ['persuasive', 'opinion'],
  flow: ['narrative'],
  expression: ['persuasive', 'narrative'],
  volume: ['persuasive'],
  register: ['opinion', 'argument'],
}

export function promptTagsFor(gap: Gap): string[] {
  return GAP_PROMPT_TAGS[gap] ?? []
}

export function skillFor(gap: Gap): string {
  return GAP_SKILL[gap]
}

/**
 * Whether a string read back out of the database is still a gap we know.
 *
 * Stored evaluations outlive the code that wrote them. A gap retired in a
 * later release leaves rows behind, and reading one of those as a skill would
 * hand `undefined` to whatever asked. Callers treat an unknown gap as no gap,
 * which is the same state as a student who has never recorded — already an
 * ordinary case everywhere downstream.
 */
export function isGap(value: unknown): value is Gap {
  return typeof value === 'string' && value in GAP_SKILL
}

/**
 * Read one submission for what it can honestly say.
 *
 * Returns every signal it finds rather than only the worst, because the teacher
 * screen shows the reasoning and a single number with no context is exactly the
 * kind of thing that gets over-read.
 */
export function readSubmission(s: SubmissionSignals): Signal[] {
  const out: Signal[] = []
  const wpm = s.words_per_minute ?? 0
  const fpm = s.filler_per_minute ?? 0
  const spoke = s.duration_seconds ?? 0
  const asked = s.target_seconds ?? 0

  if (wpm >= PACE_VERY_FAST) {
    out.push({ gap: 'pace', weight: 0.9, because: `spoke at about ${Math.round(wpm)} words a minute` })
  } else if (wpm >= PACE_FAST) {
    out.push({ gap: 'pace', weight: 0.6, because: `spoke at about ${Math.round(wpm)} words a minute` })
  }

  if (fpm >= FILLERS_NOTABLE * 2) {
    out.push({ gap: 'fluency', weight: 0.8, because: 'reached for a filler often' })
  } else if (fpm >= FILLERS_NOTABLE) {
    out.push({ gap: 'fluency', weight: 0.5, because: 'reached for a filler fairly often' })
  }

  // "Short" only means short of what was asked. A student who was asked for
  // twenty-five seconds and gave thirty has done the task.
  if (asked > 0 && spoke > 0 && spoke < asked * 0.5) {
    out.push({ gap: 'length', weight: 0.85, because: `spoke for ${Math.round(spoke)}s of the ${Math.round(asked)}s asked` })
  } else if (asked > 0 && spoke > 0 && spoke < asked * 0.75) {
    out.push({ gap: 'length', weight: 0.55, because: `stopped a little short of the ${Math.round(asked)}s asked` })
  }

  const register = s.register_per_minute ?? 0
  if (register >= REGISTER_FREQUENT) {
    out.push({ gap: 'register', weight: 0.5, because: 'used casual and first-language words often for a prepared talk' })
  } else if (register >= REGISTER_NOTABLE) {
    out.push({ gap: 'register', weight: 0.35, because: 'a few casual words for a prepared talk' })
  }

  // --- what only the audio can say -----------------------------------------
  //
  // Each of these is guarded by its own presence check rather than by one test
  // for "are there acoustics", because a payload can be partly usable: a pitch
  // tracker that found no voice still leaves the pause measurements standing.

  const longest = s.longest_pause_seconds ?? 0
  if (longest >= PAUSE_LONG) {
    out.push({ gap: 'flow', weight: 0.75, because: `stopped for about ${Math.round(longest)}s mid-way` })
  } else if (longest >= PAUSE_NOTABLE) {
    out.push({ gap: 'flow', weight: 0.45, because: `paused for about ${Math.round(longest)}s mid-way` })
  }

  if ((s.pause_ratio ?? 0) >= PAUSE_SHARE_HALTING && (s.pause_count ?? 0) >= PAUSE_STOPS_HALTING) {
    out.push({
      gap: 'flow',
      weight: 0.5,
      because: `silent for about ${Math.round((s.pause_ratio ?? 0) * 100)}% of it, across ${s.pause_count} stops`,
    })
  }

  // Zero is "no voice found", not "perfectly flat". Reading it as flat would
  // hand a monotone verdict to every student whose recording was too noisy to
  // track, which is disproportionately the ones recording in a crowded house.
  const spread = s.pitch_variation_semitones ?? 0
  if (spread > 0 && spread <= MONOTONE_FLAT) {
    out.push({ gap: 'expression', weight: 0.7, because: 'stayed on close to one note throughout' })
  } else if (spread > 0 && spread <= MONOTONE_NARROW) {
    out.push({ gap: 'expression', weight: 0.4, because: 'the voice moved very little' })
  }

  const evenness = s.volume_consistency
  if (typeof evenness === 'number' && evenness <= VOLUME_UNEVEN) {
    out.push({ gap: 'volume', weight: 0.55, because: 'the level dropped away within sentences' })
  }

  return out
}

/**
 * Read a teacher's rubric for what it says about the gap.
 *
 * Levels 1 and 2 are the two anchors describing something that visibly did not
 * work; 3 and 4 describe something that did. Only the first two produce a
 * signal, because "it went fine" is not a thing to practise.
 *
 * ── Why these are not 1.0 and 0.7 (product owner, 2026-09-09) ─────────────
 *
 * They were, on the reasoning that a teacher watching somebody in a room beats
 * any measurement of them alone in a bedroom. That is still true of a teacher
 * with time. It is not true of the teacher this tool is built for: the whole
 * scoring instrument is designed around **fifteen seconds per student**, one
 * hand, no scrolling, in a noisy room, across forty students and more than one
 * cohort. A tick made under those conditions is a fast impression, and treating
 * it as the most certain thing in the system overstated it.
 *
 * So they are lowered, and lowered by a specific amount rather than a vibe:
 *
 *  - **0.7 for "went wrong"** — still above the 0.65 ceiling on a fortnight of
 *    voluntary recordings, because a person watching still beats a bedroom;
 *    but now *below* a recording at 185+ words a minute (0.9), because a
 *    measurement that extreme is more certain than a rushed tick.
 *  - **0.45 for "struggled"** — level 2 is the softer anchor, and it now sits
 *    just under "reached for a filler fairly often" rather than above it.
 *
 * The tie-break is unchanged and still favours the teacher: rubric signals are
 * listed first in `considered`, so on an exact tie their judgement wins. What
 * changed is that it can now be outvoted by evidence, which is the point.
 */
export function readRubric(rubric: Rubric): Signal[] {
  const out: Signal[] = []
  for (const [dim, level] of Object.entries(rubric) as Array<[Dimension, number]>) {
    const gap = DIMENSION_GAP[dim]
    if (!gap || typeof level !== 'number') continue
    if (level === 1) out.push({ gap, weight: 0.7, because: `a teacher saw this go wrong in the room` })
    else if (level === 2) out.push({ gap, weight: 0.45, because: `a teacher saw this struggle in the room` })
  }
  return out
}

/**
 * The dimensions a teacher watched and found fine.
 *
 * `readRubric` above emits nothing for levels 3 and 4, on the sound reasoning
 * that "it went fine" is not a thing to practise. But it is a thing to *know*,
 * and throwing it away left the system unable to tell two very different
 * situations apart: a gap nobody looked at, and a gap somebody watched closely
 * and saw go well. Both decayed at the same rate.
 *
 * That is the difference between a gap left open and a gap **filled**, and for
 * `composure` and `audience` a teacher is the only person who can report it.
 */
export function readRubricCleared(rubric: Rubric): Gap[] {
  const out = new Set<Gap>()
  for (const [dim, level] of Object.entries(rubric) as Array<[Dimension, number]>) {
    const gap = DIMENSION_GAP[dim]
    if (gap && (level === 3 || level === 4)) out.add(gap)
  }
  return [...out]
}

/**
 * The gaps that nerves can *produce*, rather than merely accompany.
 *
 * This is the one place the model says that two findings might be one finding.
 * Everywhere else a gap is an independent hypothesis and the pooling treats it
 * that way, which is right — `register` and `structure` have nothing to do with
 * each other. But a student who is frightened does four specific things, and
 * each of them is measured here as a gap in its own right:
 *
 *  - `fluency` — cognitive load under threat comes out as hesitation markers.
 *  - `flow` — the freeze. A long silent stop mid-way is the single most
 *    visible thing anxiety does to a speaker.
 *  - `volume` — trailing off inside a sentence, which is breath, not choice.
 *
 * The list is deliberately short and stops well before the plausible. Nerves
 * can be argued into almost any gap, and a list that long would make
 * `composure` the permanent focus of every anxious student in the cohort —
 * which is the opposite of useful, because it would stop naming the specific,
 * fixable thing they could actually change this week.
 *
 * ── Why `pace` is not here, though rushing is a classic nerves behaviour ──
 *
 * It was, and the test *"an extreme measurement outvotes a fifteen-second
 * tick"* failed: a composure tick plus a 230 w.p.m. recording came out as
 * composure. That test pins a decision made deliberately — a teacher marking
 * forty students in a noisy room cannot outvote a measurement that far past
 * the line — and the cause link had quietly returned the teacher's authority
 * through a side door, which is the exact failure it was written to prevent.
 *
 * The principle that settles it, rather than the test result: the three above
 * are cases where the teacher and the microphone are describing **the same
 * observable**. A teacher who saw somebody freeze and an audio track with a
 * six-second silence recorded one event twice, and pooling them as two
 * independent problems is simply wrong. Fast speech is different — the teacher
 * saw fear, the microphone measured speed, and joining them takes an
 * *inference* about why the student was fast. Excitement, a memorised script,
 * and a naturally quick speaker all produce the same number. An inference is
 * not evidence, and this file does not let one move weight around.
 *
 * NOTE the direction. This does **not** say a calm student is fluent; that
 * inference is false and would be dangerous, because disfluency in an L2
 * speaker is at least as often word-retrieval as it is nerves, and a false
 * clearance would suppress a gap the app can plainly hear. It says only that
 * when a teacher has *already reported* nerves and the audio shows one of
 * these, the two are probably the same event.
 */
const NERVE_SYMPTOMS: Gap[] = ['fluency', 'flow', 'volume']

/**
 * How much of a symptom's evidence belongs to the cause instead.
 *
 * A transfer, not a bonus: `composure` gains exactly what the symptom gives
 * up. The alternative — boosting the cause and leaving the symptom at full
 * strength — would count one recording twice, which is the thing the pooling
 * rules above exist to prevent.
 *
 * Half, because the attribution is a likelihood and not a finding. A nervous
 * student may also genuinely be short of words, and leaving half the weight on
 * the symptom is what lets it stay visible as the leading secondary rather than
 * disappearing into the diagnosis.
 */
const CAUSE_TRANSFER = 0.5

/**
 * The symptom, in the words of what was actually observed.
 *
 * Deliberately not `GAP_LABEL`, which is written for a student and says
 * "Getting started" where a teacher needs to read the behaviour. This sentence
 * goes on the teacher's screen to explain why a measurement they can see was
 * attributed to something they marked, and it only works if it names both.
 */
const SYMPTOM_WORD: Record<string, string> = {
  fluency: 'the hesitation',
  flow: 'the long stop',
  volume: 'the voice dropping away',
}

/** What the evidence says is *behind* the gap, when two sources let us tell. */
export type Cause = 'nerves' | 'retrieval' | null

/**
 * What a teacher's composure mark says about nerves, if they made one.
 *
 * `live` and `ruled-out` are not two ends of one scale being read as a number
 * — they answer different questions and are used for different things, which
 * is why this returns a word and not a level.
 */
function nervesFrom(rubric: Rubric | null): 'live' | 'ruled-out' | null {
  const level = rubric?.composure
  if (typeof level !== 'number') return null
  if (level === 1 || level === 2) return 'live'
  if (level === 3 || level === 4) return 'ruled-out'
  return null
}

/**
 * A rubric level as a problem weight, so a run of them reads like a run of
 * recordings. 4 is zero problem; 1 is the whole problem.
 */
const RUBRIC_PROBLEM: Record<number, number> = { 1: 1, 2: 0.6, 3: 0.2, 4: 0 }

/**
 * Which way a gap has been going in the room, rather than on a phone.
 *
 * `gapTrajectory` below reads stored recordings through `readSubmission`, which
 * produces seven of the eleven gaps. The other four — composure, audience,
 * clarity and structure — came back `unknown` **every time, for everybody**,
 * because nothing in a recording proposes them. And `handOver` only gives the
 * large "leave it alone, it is working" nudge when a trajectory says
 * `improving`, so a student who genuinely fixed their composure could never be
 * recognised as having fixed it, and the tool would keep asking.
 *
 * Two readings rather than four. A class happens weekly at most, so demanding
 * four turns would mean a month before a teacher's own observations counted for
 * anything — and unlike a phone, a teacher watching twice and seeing a
 * difference is already two considered judgements.
 */
export function rubricTrajectory(gap: Gap, rubrics: Rubric[]): Trajectory {
  const dims = (Object.keys(DIMENSION_GAP) as Dimension[]).filter((d) => DIMENSION_GAP[d] === gap)
  if (dims.length === 0) return 'unknown'

  const readings: number[] = []
  for (const r of rubrics) {
    let worst = -1
    for (const d of dims) {
      const level = r[d]
      if (typeof level === 'number' && RUBRIC_PROBLEM[level] !== undefined) {
        worst = Math.max(worst, RUBRIC_PROBLEM[level])
      }
    }
    if (worst >= 0) readings.push(worst)
  }
  if (readings.length < 2) return 'unknown'

  const half = Math.floor(readings.length / 2)
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const early = mean(readings.slice(0, half))
  const late = mean(readings.slice(half))

  if (early === 0 && late === 0) return 'unknown'
  if (late < early - 0.15) return 'improving'
  return 'stalled'
}

/**
 * The trajectory, from whichever evidence can actually see this gap.
 *
 * Recordings first, because there are more of them and they are not a
 * judgement; a teacher's sequence when the recordings have nothing to say.
 */
export function trajectoryFor(gap: Gap, takes: SubmissionSignals[], rubrics: Rubric[] = []): Trajectory {
  const fromTakes = gapTrajectory(gap, takes)
  return fromTakes === 'unknown' ? rubricTrajectory(gap, rubrics) : fromTakes
}

/**
 * Read what the model heard, for what it can be trusted to say.
 *
 * Capped at 0.5 — below every band a measurement produces — and that ceiling
 * is the point. This is an impression of one recording, formed by a model, and
 * it exists to *corroborate and explain* rather than to decide. Its real value
 * is the `because` line: "sounded rushed" is a sentence a teacher can check
 * against their own memory of the student, which a words-per-minute figure is
 * not.
 *
 * Nothing here reads a state of mind, because nothing upstream is allowed to
 * report one. `energy` is movement in the voice; a flat delivery is a thing
 * that happened to the sound, not a thing that was true about the speaker.
 */
export function readDelivery(d: DeliveryRead | null | undefined): Signal[] {
  if (!d) return []
  const out: Signal[] = []

  if (d.pace === 'rushed') out.push({ gap: 'pace', weight: 0.5, because: 'sounded rushed' })
  else if (d.pace === 'quick') out.push({ gap: 'pace', weight: 0.3, because: 'sounded quick' })

  if (d.pauses === 'long') out.push({ gap: 'flow', weight: 0.5, because: 'long silences between points' })
  else if (d.pauses === 'frequent') out.push({ gap: 'flow', weight: 0.3, because: 'stopped and restarted often' })

  if (d.volume === 'fades') out.push({ gap: 'volume', weight: 0.45, because: 'the voice fell away as sentences ended' })

  if (d.energy === 'flat') out.push({ gap: 'expression', weight: 0.5, because: 'the voice stayed level throughout' })

  /**
   * Being hard to follow, which nothing else in the pipeline can see.
   *
   * The model judges `clarity` on every recording and this function threw it
   * away, which left `clarity` reachable only by a teacher ticking
   * intelligibility. So the app had an opinion about whether somebody was easy
   * to understand, formed it every single time, and could not act on it.
   *
   * Weighted like the rest of this function — an impression, not a
   * measurement — and it earns its place by being the only automated view of
   * a gap the product otherwise cannot reach on its own.
   */
  if (d.clarity === 'hard to follow') out.push({ gap: 'clarity', weight: 0.5, because: 'took real effort to follow' })
  else if (d.clarity === 'some effort') out.push({ gap: 'clarity', weight: 0.3, because: 'took a little effort to follow' })

  /**
   * Shape, which used to be a thing only a teacher could see.
   *
   * `structure` was one of four gaps no amount of home practice could ever
   * propose — and unlike composure and audience, there was no good reason for
   * it. Whether a talk had a beginning, a middle and an end is visible in the
   * transcript we already produce, so it is now asked for and acted on.
   *
   * Absent on every take recorded before 2026-09-09, and absence stays absence
   * rather than becoming a verdict about somebody's old recordings.
   */
  if (d.structure === 'none') out.push({ gap: 'structure', weight: 0.5, because: 'it circled rather than going anywhere' })
  else if (d.structure === 'loose') out.push({ gap: 'structure', weight: 0.3, because: 'the order wandered' })

  // `clarity` is read above, beside the comment explaining why. A second,
  // near-identical pair of branches lived here — same conditions, same weights,
  // added when `structure` was wired in and the existing one was not noticed.
  // Pooling was unaffected, because `strongestIn` takes the max per gap, but
  // BOTH signals landed in `considered` and `ClassPrep` joins every `because`
  // together — so a teacher read "took real effort to follow; took effort to
  // follow", and on the `some effort` path the identical sentence twice.

  if (d.register === 'casual') out.push({ gap: 'register', weight: 0.3, because: 'sounded like talking to a friend rather than to a room' })

  return out
}

/**
 * How many voluntary recordings make a body of evidence.
 *
 * **Three, and the number was already decided.** `evaluation.test.ts` has
 * asserted since it was written that a submission plus three practice takes
 * earns `good` — so three is this file's existing standard for corroboration,
 * and raising it to four to match `gapTrajectory` would have been overturning
 * a decision rather than fixing a bug. The bug was that there was no threshold
 * at all, not that the threshold was in the wrong place.
 *
 * It does two jobs, answered with one number on purpose — two arbitrary
 * thresholds are harder to defend than one: it scales the weight of a practice
 * signal, and it is the point at which practice counts as an independent
 * *source* in `evaluate`.
 */
export const ENOUGH_PRACTICE = 3

/**
 * Read practice the student chose to do, for what recurs.
 *
 * The unit here is the pattern, not the recording. A gap is weighted by how
 * much of their own practice shows it, so five takes at 210 words a minute is a
 * strong signal and one is nearly nothing — which is the right way round,
 * because the whole value of unassigned practice is that there is a lot of it
 * and nobody was performing for it.
 *
 * Capped below a rubric's weight on purpose. However consistent a measurement
 * of someone alone in a bedroom is, it is still a measurement of someone alone
 * in a bedroom.
 */
export function readPractice(takes: SubmissionSignals[]): Signal[] {
  if (takes.length === 0) return []

  /**
   * How often a gap showed up, and how hard it showed up.
   *
   * Counting alone threw the severity away: `readSubmission` had already
   * decided that 250 words a minute is a 0.9 and 156 is a 0.6, and this
   * reduced both to "one hit for pace". Three barely-fast recordings read
   * exactly like three wildly-fast ones, which is the wrong way round — the
   * whole reason to look at a fortnight of practice is that it can tell a
   * habit from a bad morning, and a habit has a size.
   */
  const hits = new Map<Gap, { n: number; total: number }>()
  for (const t of takes) {
    // One take contributes at most once per gap: a single recording that is
    // both fast and short should not count twice for pace. Its strongest
    // reading is the one that counts.
    const strongest = new Map<Gap, number>()
    for (const sig of readSubmission(t)) {
      strongest.set(sig.gap, Math.max(strongest.get(sig.gap) ?? 0, sig.weight))
    }
    for (const [gap, w] of strongest) {
      const acc = hits.get(gap) ?? { n: 0, total: 0 }
      acc.n += 1
      acc.total += w
      hits.set(gap, acc)
    }
  }

  /**
   * How much to trust the sample, not just the share.
   *
   * `share` alone made one recording maximally convincing: one take, one hit,
   * `share = 1`, weight at the 0.65 ceiling — which outranked "spoke at 160
   * words a minute" (0.6) and sat just under "a teacher watched this struggle
   * in the room" (0.7), on the strength of a single evening. Every other
   * function here already guards a small sample: `gapTrajectory` and
   * `readDirection` both want four takes, `standingBoost` wants `seen >= 2`.
   * This one wanted none.
   *
   * Scaled rather than gated, because the argument below still holds: silently
   * dropping evidence is worse than showing it as weak. A single take is still
   * reported, still visible to the teacher with its reasoning, and simply is
   * not allowed to decide anything on its own.
   */
  const trust = Math.min(1, takes.length / ENOUGH_PRACTICE)

  const out: Signal[] = []
  for (const [gap, { n, total }] of hits) {
    const share = n / takes.length
    // How hard it showed up on the occasions it did, which replaces the flat
    // 0.8 that used to stand in for severity. A pattern of severe readings now
    // reaches the ceiling; a pattern of marginal ones does not.
    const severity = total / n
    // A third of their practice is where a pattern stops being noise. Below
    // that it is reported at a weight too low to decide anything, because the
    // teacher screen shows the reasoning and silently dropping evidence is
    // worse than showing it as weak.
    out.push({
      gap,
      weight: Math.round(Math.min(0.65, share * severity) * trust * 100) / 100,
      because: `showed up in ${n} of ${takes.length} recordings they chose to make`,
    })
  }
  return out.sort((a, b) => b.weight - a.weight)
}

/**
 * How much they have been speaking, as one of three words.
 *
 * Days rather than takes: six recordings in one sitting is an evening, and
 * three across three days is a habit. The habit is the thing that predicts
 * whether a bigger task will actually get done.
 */
export function readMomentum(daysPractised: number): Momentum {
  if (daysPractised >= 4) return 'strong'
  if (daysPractised >= 1) return 'some'
  return 'none'
}

/**
 * Has the thing they were working on actually moved?
 *
 * Measured against the gap's own evidence rather than against a general sense
 * of progress: if the focus was pace, this asks what pace has been doing, and
 * ignores everything else. A student can be getting better at the thing they
 * were asked to work on during a fortnight when their speaking overall got
 * worse, and that student should be moved on rather than drilled.
 *
 * Four recordings minimum, and `unknown` whenever the gap never showed up in
 * the evidence at all — which is different from it having improved, and is
 * usually a student who simply has not practised the kind of thing that would
 * reveal it.
 */
export function gapTrajectory(gap: Gap, takes: SubmissionSignals[]): Trajectory {
  if (takes.length < 4) return 'unknown'

  const weightIn = (t: SubmissionSignals) =>
    readSubmission(t).find((s) => s.gap === gap)?.weight ?? 0

  const half = Math.floor(takes.length / 2)
  const mean = (xs: SubmissionSignals[]) =>
    xs.reduce((a, t) => a + weightIn(t), 0) / xs.length

  const early = mean(takes.slice(0, half))
  const late = mean(takes.slice(half))

  // It was never visible here, so this evidence has nothing to say about it.
  if (early === 0 && late === 0) return 'unknown'
  // A clear fall in how strongly the gap shows. The threshold is generous
  // because the alternative — declaring progress on noise — sends a student
  // away from something they have not actually fixed.
  if (late < early - 0.15) return 'improving'
  return 'stalled'
}

/**
 * Put it together and decide.
 *
 * `previousGap` is what they were last asked to work on. It breaks ties towards
 * *changing* the subject: a student who has been told to slow down twice and
 * has now been told a third time learns that the advice is wallpaper. If the
 * evidence for the old gap is no stronger than for a new one, move on.
 *
 * The nudge is deliberately small (0.15) so it cannot override a gap the
 * evidence is still shouting about — persisting with something genuinely
 * unresolved is right, and only *ties* should break towards variety.
 */
/**
 * How hard to push away from what they were last asked to work on.
 *
 * Three cases, and the middle one is the one that needed tool work to be
 * written down anywhere:
 *
 *  - **Improving** — leave it alone, hard. Continuing to drill something a
 *    student has fixed is how a tool teaches them that its advice does not
 *    track what they do, and after that they stop reading it.
 *  - **Stalled, and they did the work** — hand over. The focus has been
 *    tested and it did not move, so the honest conclusion is that this
 *    approach is not the one for this student, not that they need more of it.
 *    Repeating advice that has already been followed and failed is the fastest
 *    way to teach somebody that trying does not help, which is the opposite of
 *    everything else in this product.
 *  - **Stalled, and they did not** — stay. Nothing has been tested yet, and
 *    moving on would be abandoning advice that never got a chance.
 *
 * Note what this does NOT do: the student who practised is not rewarded and
 * the student who did not is not punished. Both get a gap named at the same
 * size; the only thing that changes is whether it is the same one, and it
 * changes in the direction of whichever is more useful to them. Effort is
 * still not allowed to decide WHAT somebody works on.
 */
function handOver(trajectory: Trajectory, practice: number | undefined): number {
  if (trajectory === 'improving') return 0.45
  // A threshold rather than a scale. "Tested" is not a matter of degree at the
  // resolution this data has: a fortnight with two solid aimed days has tested
  // the advice and one visit has not, and pretending to know the difference
  // between 0.4 and 0.5 would be inventing precision.
  if (trajectory === 'stalled' && (practice ?? 0) >= PRACTICE_TESTED) return 0.35
  return 0.15
}

export function evaluate(input: {
  submission?: SubmissionSignals | null
  /** What the model heard in the same recording as `submission`. */
  delivery?: DeliveryRead | null
  rubric?: Rubric | null
  /** Recent takes the student made unprompted. */
  practice?: SubmissionSignals[] | null
  /** Distinct days they recorded anything, recently. Effort, never the gap. */
  daysPractised?: number
  previousGap?: string | null
  /** How many cycles running `previousGap` has already been the focus. */
  previousGapCycles?: number
  /** What `previousGap` has been doing since it was set. */
  previousGapTrajectory?: Trajectory
  /**
   * How much aimed tool work went into `previousGap` — 0 to 1, from
   * `readToolPractice`.
   *
   * Effort still cannot choose the gap; see the note on `momentum`. What it
   * can do is say how far the current advice has actually been TESTED, which
   * is a fact about the advice rather than about the student.
   */
  previousGapPractice?: number
  /**
   * How much each gap has been a problem historically — `standingBoost` in
   * `standing.ts`, capped at 0.2 per gap.
   *
   * Today's evidence cannot tell a month-long pattern from a one-off spike,
   * and this is what does. Small on purpose: history informs the choice, it
   * does not make it, and a student whose recording this morning is shouting
   * about something new must still be heard over their own past.
   */
  standing?: Record<string, number>
}): Evaluation {
  const submission = input.submission ?? null
  const delivery = input.delivery ?? null
  const rubric = input.rubric ?? null
  const practice = input.practice ?? []

  const fromSubmission = submission ? readSubmission(submission) : []
  const fromDelivery = readDelivery(delivery)
  const fromRubric = rubric ? readRubric(rubric) : []
  const fromPractice = readPractice(practice)

  // Order matters: it is the tie-break. A teacher's observation outranks
  // anything measured; a measurement of the recording outranks an impression
  // of the same recording; and both outrank a pattern across free practice.
  const considered = [...fromRubric, ...fromSubmission, ...fromDelivery, ...fromPractice]
  const momentum = readMomentum(input.daysPractised ?? 0)

  /**
   * The measurement and the model's impression are ONE source, not two.
   *
   * They are two methods pointed at the same thirty seconds of audio. When
   * they agree that is worth something — but it is nothing like a teacher and
   * a recording agreeing, which is two different rooms on two different days.
   * Counting them separately would let a single recording manufacture the
   * `good` confidence that is supposed to mean independent corroboration, and
   * that number is the one thing on the teacher's screen telling them how much
   * to trust the rest of it.
   */
  const thisRecording = [...fromSubmission, ...fromDelivery]

  /**
   * Practice is a second source only once there is enough of it.
   *
   * Without this, today's recording saying `pace` and ONE voluntary take from
   * Tuesday also saying `pace` counted as two agreeing sources and earned
   * `good` — the label this comment reserves for independent corroboration,
   * and the one thing on a teacher's screen telling them how much to trust
   * everything else. Two recordings by the same student on the same bad
   * morning are not two rooms on two days.
   *
   * The signals themselves still reach the teacher either way; this governs
   * only what the evidence is allowed to be called.
   */
  const practiceIsASource = practice.length >= ENOUGH_PRACTICE
  const sources = [rubric ? 1 : 0, thisRecording.length > 0 || submission ? 1 : 0, practiceIsASource ? 1 : 0]
    .reduce((a, b) => a + b, 0)

  // Nothing went wrong that we can see. That is a real answer and it deserves a
  // real task: the next stretch is an audience, which is the one thing a
  // recording alone can never rehearse.
  const trajectory = input.previousGapTrajectory ?? 'unknown'

  if (considered.length === 0) {
    return {
      gap: 'audience',
      confidence: sources >= 2 ? 'fair' : 'low',
      momentum,
      attempt: input.previousGap === 'audience' ? (input.previousGapCycles ?? 1) + 1 : 1,
      trajectory,
      signals: { considered, submission, rubric, practice_takes: practice.length },
      skill: GAP_SKILL.audience,
      secondary: [],
      cause: null,
    }
  }

  /**
   * Combine the evidence instead of taking the loudest single reading.
   *
   * This used to be one `Math.max` over every signal from every source, which
   * meant agreement counted for nothing. Three independent things all pointing
   * at structure at 0.5, 0.4 and 0.45 came out as 0.5 and lost to one marginal
   * pace reading at 0.6 — and the code went on to *count* that agreement a few
   * lines later and use it only to print a word on the teacher's screen. It
   * measured corroboration and then threw it away.
   *
   * Two rules now, and they are different on purpose:
   *
   *  - **Within a source, take the maximum.** One recording that is both fast
   *    and short must not vote twice for pace, and the model's impression of a
   *    recording is not independent of the measurement of the same recording —
   *    they are two methods pointed at the same thirty seconds.
   *  - **Across sources, combine.** `1 - ∏(1 - w)`, the ordinary way to pool
   *    independent evidence for one hypothesis: each source can only reduce the
   *    remaining doubt, nothing exceeds 1, and a gap three sources agree on
   *    beats a gap one source shouted about.
   *
   * What this does to the teacher is the point of it. A lone rubric tick is
   * 0.7 and no longer wins by default; a tick that agrees with what the app
   * measured is ~0.9 and decides. Their judgement counts most where it is
   * corroborated and least where it is a fast lone impression — which is the
   * honest weighting for a mark made in fifteen seconds across forty students.
   */
  const strongestIn = (signals: Signal[]): Map<Gap, number> => {
    const m = new Map<Gap, number>()
    for (const s of signals) m.set(s.gap, Math.max(m.get(s.gap) ?? 0, s.weight))
    return m
  }

  // Order matters here too: it seeds the tie-break below, and a teacher still
  // wins an exact tie.
  const perSource = [strongestIn(fromRubric), strongestIn(thisRecording), strongestIn(fromPractice)]

  const best = new Map<Gap, number>()
  for (const source of perSource) {
    for (const gap of source.keys()) {
      if (best.has(gap)) continue
      let doubt = 1
      for (const other of perSource) doubt *= 1 - (other.get(gap) ?? 0)
      best.set(gap, Math.round((1 - doubt) * 100) / 100)
    }
  }

  /**
   * Move a symptom's evidence onto its cause, where a teacher named one.
   *
   * Before this, a frightened student who froze mid-sentence produced two
   * findings — `composure` from the rubric and `flow` from the audio — and
   * the pooling treated them as two independent hypotheses competing for one
   * slot. Whichever number was larger won, and the larger one was usually the
   * measurement, so the student was handed a pausing exercise for a problem
   * that was fear. The synthesis was reading one event as two facts.
   *
   * Only fires when a teacher has scored composure 1 or 2. The recording alone
   * cannot start this: nothing in an audio track distinguishes a frightened
   * silence from a student hunting for a word, and guessing between them is
   * exactly the inference this file refuses to make.
   */
  const heardNow = strongestIn(thisRecording)
  const nerves = nervesFrom(rubric)
  const downstream = nerves === 'live'
    ? NERVE_SYMPTOMS.filter((g) => (heardNow.get(g) ?? 0) > 0)
    : []

  if (downstream.length > 0) {
    let doubt = 1 - (best.get('composure') ?? 0)
    for (const g of downstream) {
      const w = heardNow.get(g) ?? 0
      // The symptom keeps what it does not give away. Conservation, so the
      // recording is never counted twice.
      best.set(g, Math.round((w * (1 - CAUSE_TRANSFER)) * 100) / 100)
      doubt *= 1 - w * CAUSE_TRANSFER
    }
    best.set('composure', Math.round((1 - doubt) * 100) / 100)

    // The sentence a teacher needs to believe the recommendation. Weighted at
    // the transferred amount rather than the pooled total, so that folding this
    // into `student_standing` cannot inflate composure past what was actually
    // observed — `updateStanding` takes the maximum per gap, and the rubric's
    // own reading is already in there.
    const loudest = downstream
      .slice()
      .sort((a, b) => (heardNow.get(b) ?? 0) - (heardNow.get(a) ?? 0))[0]
    considered.push({
      gap: 'composure',
      weight: Math.round((heardNow.get(loudest) ?? 0) * CAUSE_TRANSFER * 100) / 100,
      because: `${SYMPTOM_WORD[loudest]} in this recording, which fits the nerves a teacher saw`,
    })
  }

  let gap: Gap = considered[0].gap
  let top = -1
  for (const [g, w] of best) {
    // Strictly greater, so the first-listed wins a tie — and rubric signals are
    // listed first, which is how a teacher's judgement outranks a measurement.
    /**
     * How hard to push away from what they were last asked to work on.
     *
     * A small nudge normally, so ties break towards variety without
     * abandoning something the evidence is still shouting about. A much
     * bigger one when that focus has actually IMPROVED — because then the
     * right move is to leave it alone. Continuing to drill something a
     * student has fixed is how a tool teaches them that its advice does not
     * track what they do, and after that they stop reading it.
     */
    const nudge = g === input.previousGap ? handOver(trajectory, input.previousGapPractice) : 0
    // History last, and least. A gap actively improving contributes nothing
    // here at all (see `standingBoost`), which is what makes a week of real
    // work on something mean the next week is about something else.
    const adjusted = w - nudge + (input.standing?.[g] ?? 0)
    if (adjusted > top) {
      top = adjusted
      gap = g
    }
  }

  // Two independent sources AGREEING is the only thing that earns 'good' — and
  // agreement is what counts, not how much was read. Three sources that point
  // three different ways is a student we do not understand yet, and it should
  // say so. One recording is 'low' however extreme the number: a student can
  // have a bad morning, and acting as though one take settled it is how a tool
  // starts telling people things about themselves that are not true.
  const agreeing = [fromRubric, thisRecording, practiceIsASource ? fromPractice : []]
    .filter((set) => set.some((s) => s.gap === gap)).length
  const confidence: Confidence = agreeing >= 2 ? 'good' : sources >= 2 ? 'fair' : 'low'

  /**
   * Everything else worth a tool, in order.
   *
   * Scored the same way the winner was — the pooled weight, less the
   * hand-over nudge, plus what history says — so the ordering here is the same
   * ordering that chose the gap, not a second opinion about it.
   */
  const secondary = [...best.entries()]
    .map(([g, w]) => ({
      gap: g,
      score: w - (g === input.previousGap ? handOver(trajectory, input.previousGapPractice) : 0) +
        (input.standing?.[g] ?? 0),
    }))
    .filter((r) => r.gap !== gap && r.score >= SECONDARY_FLOOR)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SECONDARY)
    .map((r) => r.gap)

  /**
   * Nerves ruled out, on a gap nerves would otherwise explain.
   *
   * Nothing is cleared and no gap changes — the recording said what it said.
   * What changes is the prescription. A teacher watching this student closely
   * and marking composure 3 or 4 has removed the one explanation that would
   * make breathing and exposure the right answer, which leaves reaching for
   * words. In an L2 cohort that is the more common cause anyway, and it is the
   * one the tool shelf can do something about in five minutes on a bus.
   */
  const cause: Cause = downstream.length > 0
    ? 'nerves'
    : nerves === 'ruled-out' && NERVE_SYMPTOMS.includes(gap)
      ? 'retrieval'
      : null

  return {
    gap,
    secondary,
    cause,
    confidence,
    momentum,
    // Staying on the same focus advances the count; moving resets it. The
    // count is what eventually changes the wording — see `briefFor`.
    attempt: gap === input.previousGap ? (input.previousGapCycles ?? 1) + 1 : 1,
    trajectory,
    signals: { considered, submission, rubric, practice_takes: practice.length },
    skill: GAP_SKILL[gap],
  }
}

/**
 * Choose the exercise to run in class for this student.
 *
 * Two constraints, and the second one is not negotiable: it must target the
 * skill, and it must be something this student can survive today. An activity
 * that suits the whole class is the wrong recommendation for someone who has
 * never spoken to more than four people, however well it addresses their gap —
 * a step that big is the failure experience graded exposure exists to prevent.
 */
export function recommendActivity<T extends { id: string; target_skills?: string[] | null; suits_rungs?: number[] | null }>(
  activities: T[],
  skill: string,
  rungIndex: number,
  /**
   * The skills of the secondary gaps, if any.
   *
   * An activity's `target_skills` is an array, so one exercise can address the
   * focus and something else the student is also showing — at no cost to
   * anybody, since the alternative was to ignore the rest of the ranking. The
   * focus still decides: an activity is only preferred over another on-target
   * one because it *also* covers the company.
   */
  alsoCovers: string[] = [],
): T | null {
  const canSurvive = activities.filter((a) => (a.suits_rungs ?? []).includes(rungIndex))
  const pool = canSurvive.length > 0 ? canSurvive : activities

  const onTarget = pool.filter((a) => (a.target_skills ?? []).includes(skill))
  if (onTarget.length > 0) {
    // Stable: `sort` is stable in every engine this runs on, so equal cover
    // leaves the original order, and the original order is the caller's.
    return [...onTarget].sort((a, b) =>
      alsoCovers.filter((sk) => (b.target_skills ?? []).includes(sk)).length -
      alsoCovers.filter((sk) => (a.target_skills ?? []).includes(sk)).length,
    )[0]
  }
  // Falling back to any survivable activity is right: running the wrong
  // exercise beats running none, and a class where some students have no
  // activity is a class the teacher abandons the tool in.
  return pool[0] ?? null
}

export type Direction = 'up' | 'steady' | 'down'

/**
 * Which way this student's own numbers have been moving.
 *
 * Used for exactly one thing: choosing the tone of what they are told (PRD F4,
 * F7). It never selects a gap, never changes a task, and is never shown as a
 * verdict. A student on a bad run gets warmer wording and a smaller next step,
 * not a smaller amount of truth.
 *
 * The composite is deliberately crude and deliberately weighted towards the
 * measure that can only rise. Speaking for longer is the clearest evidence of
 * someone getting braver, and it is the one a student can move on any evening
 * they decide to; pace and fillers are included because ignoring them would
 * call a week "up" when the only thing that grew was nerves.
 *
 * Four takes minimum, and `steady` whenever it is close. Telling somebody they
 * are getting worse on the strength of two recordings would be both wrong and
 * cruel, and `steady` is the honest answer far more often than either
 * direction is.
 */
export function readDirection(takes: SubmissionSignals[]): Direction {
  if (takes.length < 4) return 'steady'

  const score = (t: SubmissionSignals) => {
    /**
     * Duration against what was ASKED for, not against a fixed 90.
     *
     * The old term was `min(seconds, 90) / 90`, and it is the heaviest in this
     * score at 0.4. Against a fixed ceiling, getting more concise reads as
     * getting worse, and so does moving up a rung:
     *
     *     week 1 — asked 30s, rambled 75s  ->  75/90 = 0.83
     *     week 4 — asked 60s, tight 58s    ->  58/90 = 0.64
     *
     * Week 4 is the better performance on the harder task and the score called
     * it a slide, so the student was consoled for improving.
     *
     * **Currently inert, and honestly so.** `target_seconds` is on the
     * assignment, never on the take: `takes` has no assignment column, the
     * metrics blob holds no target (0 of 10 live rows), and `readDirectionFor`
     * reads takes alone. So every historical take falls back to 90 and this
     * behaves exactly as before. It is written this way rather than left alone
     * because the arithmetic is the part that was wrong, and it starts working
     * the moment a target reaches a stored take. See HANDOFF §0.
     */
    const target = t.target_seconds && t.target_seconds > 0 ? t.target_seconds : 90
    const seconds = Math.min((t.duration_seconds ?? 0) / target, 1)
    const fillers = 1 - Math.min(t.filler_per_minute ?? 0, 20) / 20
    // Distance from a comfortable pace, in either direction — but a missing
    // reading must not count as perfect, or a take with no metrics would read
    // as the best one they ever did.
    const wpm = t.words_per_minute
    const pace = wpm ? 1 - Math.min(Math.abs(wpm - 145), 80) / 80 : 0.5
    return seconds * 0.4 + fillers * 0.3 + pace * 0.3
  }

  const recent = takes.slice(-3)
  const earlier = takes.slice(0, -3).slice(-5)
  if (earlier.length === 0) return 'steady'

  const mean = (xs: SubmissionSignals[]) => xs.reduce((a, t) => a + score(t), 0) / xs.length
  const delta = mean(recent) - mean(earlier)

  if (delta > 0.05) return 'up'
  if (delta < -0.05) return 'down'
  return 'steady'
}

/**
 * One measured fact, said kindly, with something to measure it against.
 *
 * This is how a student learns where they are (PRD F7): a number about a
 * recording, next to a friendly reference point — never a label about them and
 * never a verdict. "You were moving at about 190 words a minute; most people
 * follow best around 140" tells somebody exactly what to do differently, and
 * says nothing at all about who they are. It is a fact they can check.
 *
 * The reference point is 140 rather than 150 because 150 is the *top* of the
 * comfortable band, not its middle — aiming a student at the edge of "fast" is
 * the one place this line could actively mislead.
 *
 * Two things it will not do:
 *
 *  - **Never a number a student should not be handed.** Hesitation and
 *    register counts are computed, used, and never shown — a tally of your own
 *    "um"s teaches you to listen for them, which produces more of them. Gaps
 *    whose natural number is one of those fall through to the up-only line.
 *  - **Never a comparison with anyone real.** "Most people" is a property of
 *    listening, not a ranking of classmates.
 *
 * The fallback is always available and always true, because a student who has
 * just recorded something must never reach a screen with a hole in it.
 */
/**
 * Which observation speaks to which gap.
 *
 * `analysis.observations` are model-written under `ABSOLUTE_RULES`, already
 * stored on the take, factual, audible and free of numbers — the right
 * material for a hint, and until now nothing read them. Matching is by word,
 * because these are free text: a miss costs the generic line, which is exactly
 * what the gap had before, so the downside of a bad pattern is no worse than
 * the status quo.
 *
 * `pace`, `length` and `flow` have cues too, and they are reached only when
 * their own number could not honestly be quoted. A measured fact a student can
 * check still beats a sentence about the same thing, so the bespoke line wins
 * whenever it is available; these are the middle tier under it, not a
 * replacement for it.
 */
const OBSERVATION_CUES: Partial<Record<Gap, RegExp>> = {
  // Only ever consulted when `words_per_minute` is missing, so a sentence
  // about how fast they sounded is the nearest true thing left.
  pace: /\b(rate|pace|speed|quick\w*|fast\w*|slow\w*|rushed?|hurried|deliberate\w*|steady)\b/i,
  // Deliberately about running out rather than about ending: "ended with a
  // summary" is an observation about shape, and using it here would tell a
  // student their talk was short when what was noticed was its structure.
  length: /\b(short\w*|brief\w*|ran out|cut off|trail\w* off|ended the recording|stopped (?:speaking|abruptly|early))\b/i,
  // Overlaps `fluency` on purpose: both gaps are read off the same pausing, and
  // which one fired decides how it is framed, not what was heard.
  flow: /\b(paus\w+|silen\w+|quiet|stopp\w+|restart\w*|rephras\w*|hesitat\w*|thread)\b/i,
  fluency: /\b(pause[ds]?|paus\w+|restart\w*|rephras\w*|hesitat\w*|filler|repeat\w*)\b/i,
  structure: /\b(structur\w*|order\w*|organis\w*|organiz\w*|beginning|ending|ended|opened|opening|topic|shape)\b/i,
  clarity: /\b(clear\w*|clarity|follow\w*|understand\w*|ran together|run together|articulat\w*)\b/i,
  expression: /\b(tone|inton\w*|pitch|monoton\w*|flat|emphas\w*|varied|variation|energy|lively)\b/i,
  volume: /\b(volume|loud\w*|quiet\w*|soft\w*|faded?|fading|trail\w*|project\w*)\b/i,
  register: /\b(casual|informal|formal|conversational|colloquial|slang)\b/i,
  composure: /\b(start\w*|began|beginning|first (?:few )?(?:second|sentence|word)s?|settle\w*|steady|steadi\w*)\b/i,
  audience: /\b(listener|audience|address\w*|direct\w*|engag\w*)\b/i,
}

export function hintFor(gap: Gap, s: SubmissionSignals, observations: string[] = []): string {
  const seconds = Math.round(s.duration_seconds ?? 0)
  const words = s.word_count ?? 0
  const grown = seconds > 0 && words > 0
    ? `You spoke for ${seconds} seconds and got ${words} words out.`
    : 'You pressed record, which is the part that counts.'

  /**
   * The middle tier, and the reason this function has three of them.
   *
   * Each bespoke sentence quotes a figure, so each first checks whether its
   * figure is worth quoting — that check is right and stays. What was wrong was
   * where it sent you when it failed: straight past the observations to a line
   * about word count, on a screen whose whole job is to say one true thing
   * about the recording that relates to what they are working on. Live, a take
   * whose gap was `flow` with a 2.4-second longest pause read "You spoke for 22
   * seconds and got 28 words out", with an audio observation about that
   * student's pausing sitting unused in the same argument.
   *
   * It bites hardest on `length`, whose guard needs `target_seconds` — which
   * comes from an assignment, and only 1 of 11 live takes has one. That hint
   * was dead for very nearly every recording.
   */
  const observed = (): string | null => {
    const cue = OBSERVATION_CUES[gap]
    const match = cue ? observations.find((o) => typeof o === 'string' && cue.test(o)) : undefined
    // Trimmed, because an observation is written to describe a recording to
    // the system and is occasionally long for a line a student reads.
    return match && match.trim().length > 0 && match.trim().length <= 160 ? match.trim() : null
  }
  /** The bespoke sentence, else an observation about this gap, else the line
   *  that can only go up. */
  const orElse = (bespoke: string | null) => bespoke ?? observed() ?? grown

  switch (gap) {
    case 'pace': {
      const wpm = Math.round(s.words_per_minute ?? 0)
      return orElse(wpm > 0
        ? `You were moving at about ${wpm} words a minute. Most people follow best around 140.`
        : null)
    }
    case 'length': {
      const asked = Math.round(s.target_seconds ?? 0)
      return orElse(asked > 0 && seconds > 0
        ? `You spoke for ${seconds} seconds, and the task asked for about ${asked}.`
        : null)
    }
    case 'flow': {
      /**
       * `PAUSE_NOTABLE`, not 3, so the hint and the gap agree about the same
       * measurement in the same units.
       *
       * `flow` fires from four routes and three of them say nothing about
       * `longest_pause_seconds`, so declining to quote a small one is right.
       * But the fourth route *is* `longest >= PAUSE_NOTABLE`, which is 2.5 —
       * so at 2.7s the evaluator named the gap because of that number and the
       * hint then refused to say it.
       *
       * The two-second drill this product teaches is protected by the
       * rounding, not by the threshold: `Math.round(2.5)` is 3, so the smallest
       * figure this can ever print is "about 3 seconds", and anything shorter
       * is below detection and never reaches the line.
       */
      const raw = s.longest_pause_seconds ?? 0
      return orElse(raw >= PAUSE_NOTABLE
        ? `There was a quiet stretch of about ${Math.round(raw)} seconds in the middle. A short pause lands well; a long one loses people.`
        : null)
    }
    default: {
      // Everything else — fillers, register, clarity, expression, volume,
      // structure, composure, audience — has no number that helps a student
      // more than it worries them, and that reasoning still holds: no hesitation
      // tally, no register count, ever.
      //
      // What did not hold was the consequence. Eight of eleven gaps returned
      // the identical sentence, and every gap in the live rows was one of the
      // eight — so those students had nothing on the screen derived from the
      // evaluation at all. An observation about the thing they are working on
      // is a fact about their own recording, which is what this line is for.
      // These eight have no bespoke sentence, so they start at the middle tier.
      return orElse(null)
    }
  }
}
