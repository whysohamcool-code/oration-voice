/**
 * Calls into the backend. In the full product these are Edge Functions; here
 * backend.ts answers them in the browser.
 */

import { callFunction, supabase } from './supabase'
import type { Acoustics } from './acoustics'

export interface SessionPlan {
  rung: { id: string; order_index: number; title: string; description: string }
  /** Sessions finished on the current stage. */
  reps: number
  prompt: { id: string; text: string }
  promptPriorReps: number
  drill: { id: string; title: string; say: string | null; instructions: string } | null
  reframe: { worry: string; counters: string[] } | null
  session: { minutes: number; speakSeconds: number }
  /** What the student is working on, once a recording has been read. */
  focus: { toolSkills: string[]; label: string } | null
}

export interface SessionResult {
  xp: number
  xpGained: number
  streak: number
}

export interface TakeResult {
  /** Who listened: Gemini, the browser, or the waveform alone. */
  source: string
  transcript: string
  /** `note` is the reference point a number is read against, where one exists. */
  shown: Array<{ label: string; value: string; note?: string }>
  /** What this recording was about. Null when no words were picked up. */
  reading: { label: string; confidence: string | null } | null
  feedback: { feed_back: string[]; feed_forward: { step: string; why: string } }
  /** One measured thing about this recording, with something to compare it to. */
  hint?: string
}

/** The recording stays in memory on this device; the path is only a handle. */
export async function uploadTake(userId: string, blob: Blob): Promise<string> {
  const path = `${userId}/${Date.now()}/take`
  const { error } = await supabase.storage.from('takes').upload(path, blob)
  if (error) throw error
  return path
}

export const api = {
  processTake: (body: {
    audioPath: string
    promptText?: string
    durationSeconds: number
    targetSeconds?: number
    acoustics?: Acoustics | null
  }) => callFunction<TakeResult>('takes-process', body),

  nextSession: () => callFunction<SessionPlan>('session-next'),

  /** `promptId` is sent only when something was actually recorded. */
  completeSession: (body: { promptId?: string }) =>
    callFunction<SessionResult>('sessions-complete', body),
}

/** Turn any thrown error into something worth showing a person. */
export function messageFor(err: unknown): string {
  const m = err instanceof Error ? err.message : ''
  return m || 'Something went wrong. Please try again.'
}
