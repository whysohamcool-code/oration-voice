/** Everything the prototype remembers. It lives in this browser and nowhere else. */
import type { SubmissionSignals } from './shared/evaluation.ts'
import type { ScheduleEntry } from './shared/scheduling.ts'
import type { Answers } from './intake.ts'
import type { Rubric } from './shared/rubric.ts'

/** What was measured from one recording. Null means it was not measured. */
export interface PracticeEntry {
  at: string | null
  prompt: string
  source: string
  seconds: number | null
  words: number | null
  wordsPerMinute: number | null
  fillers: number | null
  fillersPerMinute: number | null
  pauseRatio: number | null
  pauses: number | null
  longestPause: number | null
  volumeEvenness: number | null
  pitchSemitones: number | null
  focus: string | null
  confidence: string | null
}

export interface State {
  /** One entry per recording, oldest first. */
  log: PracticeEntry[]
  xp: number
  streak: number
  lastActive: string | null
  /** Index into the home stages, and sessions finished on that stage. */
  stage: number
  reps: number
  sessions: number
  takes: SubmissionSignals[]
  schedule: ScheduleEntry[]
  focus: string | null
  /** Whether the self-check questions have been offered, and the answers. */
  asked: boolean
  intake: Answers | null
}

const KEY = 'oration.demo'
const GEMINI = 'oration.geminiKey'
const fresh = (): State => ({
  xp: 0, streak: 0, lastActive: null, stage: 0, reps: 0, sessions: 0,
  takes: [], schedule: [], focus: null, asked: false, intake: null, log: [],
})

/** Practice saved before there was a log still has its measurements. */
function fromTakes(takes: SubmissionSignals[]): PracticeEntry[] {
  return takes.map((t) => ({
    at: null, prompt: '', source: '',
    seconds: t.duration_seconds ?? null,
    words: t.word_count ?? null,
    wordsPerMinute: t.words_per_minute ?? null,
    fillers: null,
    fillersPerMinute: t.filler_per_minute ?? null,
    pauseRatio: t.pause_ratio ?? null,
    pauses: t.pause_count ?? null,
    longestPause: t.longest_pause_seconds ?? null,
    volumeEvenness: t.volume_consistency ?? null,
    pitchSemitones: t.pitch_variation_semitones ?? null,
    focus: null, confidence: null,
  }))
}

let memory = fresh()

export function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const stored = JSON.parse(raw)
      memory = { ...fresh(), ...stored }
      if (!stored.log) memory.log = fromTakes(memory.takes)
    }
  } catch { /* private window: keep it in memory */ }
  return memory
}

export function logPractice(entry: PracticeEntry): void {
  const state = load()
  const log = [...state.log, entry]
  // The first recording is always kept, to compare the latest against.
  save({ ...state, log: log.length > 20 ? [log[0], ...log.slice(-19)] : log })
}

export function save(state: State): void {
  memory = state
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* see above */ }
}

export function reset(): void {
  memory = fresh()
  classMemory = freshClass()
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem(CLASS)
  } catch { /* nothing stored */ }
}

/** The teacher demo's sample class, kept apart from the student's practice. */
export type ClassMode = 'groups' | 'class'

export interface ClassState {
  stage: 'plan' | 'live' | 'after'
  mode: ClassMode
  /** Index into the activities that suit the mode. */
  activity: number
  /** What the teacher marked, by sample student's name. */
  turns: Record<string, Rubric>
}

const CLASS = 'oration.demoClass'
const freshClass = (): ClassState => ({ stage: 'plan', mode: 'groups', activity: 0, turns: {} })

let classMemory = freshClass()

export function loadClass(): ClassState {
  try {
    const raw = localStorage.getItem(CLASS)
    if (raw) classMemory = { ...freshClass(), ...JSON.parse(raw) }
  } catch { /* private window: keep it in memory */ }
  return classMemory
}

export function saveClass(state: ClassState): void {
  classMemory = state
  try { localStorage.setItem(CLASS, JSON.stringify(state)) } catch { /* see above */ }
}

/** The date where the student is, not in UTC: 1 am in India is already today. */
export function today(daysAgo = 0): string {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  return d.toLocaleDateString('en-CA')
}

/** A streak counts only while yesterday or today is still on it. */
export function currentStreak(s: State): number {
  return s.lastActive === today() || s.lastActive === today(1) ? s.streak : 0
}

let serverKey: Promise<boolean> | null = null

/**
 * Whether the Docker server holds a Gemini key. Only a yes or no ever reaches
 * the browser. A static host or the dev server has no such endpoint: no.
 */
export function serverHasKey(): Promise<boolean> {
  serverKey ??= fetch('api/status', { signal: AbortSignal.timeout(4000) })
    .then(async (res) => res.ok && (await res.json()).gemini === true)
    .catch(() => false)
  return serverKey
}

export function geminiKey(): string {
  try { return localStorage.getItem(GEMINI) ?? '' } catch { return '' }
}

export function setGeminiKey(key: string): void {
  try {
    if (key) localStorage.setItem(GEMINI, key)
    else localStorage.removeItem(GEMINI)
  } catch { /* storage blocked: the key simply is not kept */ }
}
