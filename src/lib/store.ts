/** Everything the prototype remembers. It lives in this browser and nowhere else. */
import type { SubmissionSignals } from './shared/evaluation.ts'
import type { ScheduleEntry } from './shared/scheduling.ts'

export interface State {
  xp: number
  streak: number
  lastActive: string | null
  /** Index into the home stages, and sessions finished on that stage. */
  stage: number
  reps: number
  takes: SubmissionSignals[]
  schedule: ScheduleEntry[]
  focus: string | null
  words: string[]
}

const KEY = 'oration.demo'
const GEMINI = 'oration.geminiKey'
const fresh = (): State => ({
  xp: 0, streak: 0, lastActive: null, stage: 0, reps: 0,
  takes: [], schedule: [], focus: null, words: [],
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
  try { localStorage.removeItem(KEY) } catch { /* nothing stored */ }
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
