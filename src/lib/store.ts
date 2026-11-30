/** Everything the prototype remembers. It lives in this browser and nowhere else. */
import type { SubmissionSignals } from './shared/evaluation.ts'
import type { ScheduleEntry } from './shared/scheduling.ts'
import type { Answers } from './intake.ts'
import type { Rubric } from './shared/rubric.ts'

export interface State {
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
  takes: [], schedule: [], focus: null, asked: false, intake: null,
})

let memory = fresh()

export function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) memory = { ...fresh(), ...JSON.parse(raw) }
  } catch { /* private window: keep it in memory */ }
  return memory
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
