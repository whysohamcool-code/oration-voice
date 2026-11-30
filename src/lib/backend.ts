/**
 * The prototype's backend, running in the browser.
 *
 * In the full product these are Supabase Edge Functions. Here they answer with
 * the same shapes, using the same rule files (copied into ./shared), so the
 * screens above them are the real ones and there is nothing to sign in to.
 */
import rungsJson from '../../content/published/rungs.json'
import promptsJson from '../../content/published/prompts.json'
import drillsJson from '../../content/published/drills.json'
import reframesJson from '../../content/published/reframes.json'
import { computeMetrics, studentFacingMetrics } from './shared/metrics.ts'
import {
  choosePrompt, nextIntervalDays, sessionBudgetMinutes, speakSecondsFor, toolCountFor,
} from './shared/scheduling.ts'
import {
  briefFor, evaluate, hintFor, labelFor, listenNowFor, toolSkillsForFocus,
  type Gap, type SubmissionSignals,
} from './shared/evaluation.ts'
import type { Acoustics } from './acoustics'
import { geminiListen, type Heard } from './gemini'
import { geminiKey, load, save } from './store'
import { transcript as liveTranscript } from './voice'

export const recordings = new Map<string, Blob>()

export const rungs = rungsJson
  .filter((r) => r.context === 'home')
  .map((r) => ({ ...r, id: `rung-${r.order_index}`, status: 'published' }))
const prompts = promptsJson.map((p, i) => ({ ...p, id: `prompt-${i}` }))
const drills = drillsJson
  .filter((d) => !d.timed)
  .map((d, i) => ({ ...d, id: `drill-${i}`, say: (d as { say?: string }).say ?? null }))

const today = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('en-CA')
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]

function sessionNext() {
  const s = load()
  const rung = rungs[Math.min(s.stage, rungs.length - 1)]
  const momentum = s.takes.length >= 3 ? 'some' : 'none'
  const atLevel = prompts.filter((p) => p.level === rung.order_index)
  const pool = atLevel.length ? atLevel : prompts
  const choice = choosePrompt(pool, s.schedule, new Date())
  const prompt = prompts.find((p) => p.id === choice?.promptId) ?? pool[0]
  const gap = s.focus as Gap | null
  const skills = gap ? toolSkillsForFocus(gap) : []
  const aimed = drills.filter((d) => skills.includes(d.skill))
  const minutes = sessionBudgetMinutes(rung.order_index, momentum)
  const reframe = pick(reframesJson)

  return {
    rung: { id: rung.id, order_index: rung.order_index, title: rung.title, description: rung.description, context: 'home' },
    reps: s.reps,
    prompt: { id: prompt.id, text: prompt.text },
    promptReason: choice?.reason,
    promptPriorReps: s.schedule.find((e) => e.prompt_id === prompt.id)?.reps ?? 0,
    drill: pick(aimed.length ? aimed : drills),
    reframe: { id: 'reframe', worry: reframe.worry, counters: reframe.counters },
    task: null,
    restToday: false,
    takesLeft: null,
    session: { minutes, speakSeconds: speakSecondsFor(rung.order_index, momentum), toolCount: toolCountFor(minutes) },
    focus: gap ? { toolSkills: skills, label: labelFor(gap) } : null,
    nextStep: null,
  }
}

function sessionComplete(body: { promptId?: string }) {
  const s = load()
  if (s.lastActive !== today()) {
    s.streak = s.lastActive === today(1) ? s.streak + 1 : 1
    s.lastActive = today()
  }
  s.xp += 20
  s.reps += 1

  if (body.promptId) {
    const old = s.schedule.find((e) => e.prompt_id === body.promptId)
    const reps = (old?.reps ?? 0) + 1
    const due = new Date(Date.now() + nextIntervalDays(reps) * 86_400_000).toISOString()
    s.schedule = [
      ...s.schedule.filter((e) => e.prompt_id !== body.promptId),
      { prompt_id: body.promptId, reps, due_at: due },
    ]
  }

  const next = rungs[s.stage + 1]
  const needed = next?.unlock_rule.min_sessions ?? Infinity
  const advanced = Boolean(next) && s.reps >= needed
  if (advanced) { s.stage += 1; s.reps = 0 }
  save(s)

  const rung = rungs[s.stage]
  return {
    sessionId: `session-${Date.now()}`, xp: s.xp, xpGained: 20, streak: s.streak, advanced,
    rung: { id: rung.id, title: rung.title, order_index: rung.order_index },
  }
}

/** What the waveform alone can honestly say: sound and silence, never words. */
function waveformOnly(seconds: number, a: Acoustics | null) {
  const shown: Array<{ label: string; value: string; note?: string }> = [
    { label: 'Seconds recorded', value: String(seconds) },
  ]
  let step = 'Play it back once, all the way through.'
  let why = 'This time, try to say one more sentence than before.'
  if (a) {
    shown.push(
      { label: 'Silence', value: `${Math.round(a.pause_ratio * 100)}%` },
      { label: 'Pauses', value: String(a.pause_count) },
      { label: 'Longest pause', value: `${a.longest_pause_seconds.toFixed(1)}s` },
    )
    const gap: Gap | null =
      a.longest_pause_seconds >= 4 ? 'flow'
      : a.volume_consistency < 0.35 ? 'volume'
      : a.pitch_variation_semitones > 0 && a.pitch_variation_semitones < 2.5 ? 'expression'
      : null
    if (gap) { step = listenNowFor(gap); why = briefFor(gap) }
  }
  const feed_back = [
    `You recorded for ${seconds} seconds. That counts.`,
    a
      ? 'No words were picked up, so this is read from the sound of your recording only.'
      : 'No words were picked up, and this browser could not read the sound of the recording.',
  ]
  return { transcript: '', shown, feedback: { feed_back, feed_forward: { step, why } }, reading: null }
}

async function takesProcess(body: {
  audioPath: string
  promptText?: string
  durationSeconds: number
  targetSeconds?: number
  acoustics?: Acoustics | null
}) {
  const blob = recordings.get(body.audioPath)
  if (!blob) throw new Error('We could not find that recording.')
  const acoustics = body.acoustics ?? null
  const seconds = Math.max(1, Math.round(body.durationSeconds))
  const done = { taskDone: false, milestone: null, direction: 'steady' as const }

  let text = ''
  let heard: Heard | null = null
  let source = 'browser speech recognition'
  const key = geminiKey()
  if (key) {
    try {
      heard = await geminiListen(blob, key, body.promptText ?? 'speak aloud')
      text = heard.transcript
      source = 'Gemini'
    } catch (err) {
      console.warn('Gemini failed, using the browser instead:', err)
      source = 'browser speech recognition (Gemini did not answer, so check your key)'
    }
  }
  if (!heard) text = liveTranscript()

  if (!text) return { ...waveformOnly(seconds, acoustics), ...done, source: 'waveform analysis' }

  const metrics = computeMetrics(text, seconds, source, acoustics)
  const signals: SubmissionSignals = {
    words_per_minute: metrics.words_per_minute,
    filler_per_minute: metrics.filler_per_minute,
    register_per_minute: metrics.register_per_minute,
    word_count: metrics.word_count,
    duration_seconds: metrics.duration_seconds,
    target_seconds: body.targetSeconds,
    longest_pause_seconds: metrics.acoustics?.longest_pause_seconds,
    pause_ratio: metrics.acoustics?.pause_ratio,
    pause_count: metrics.acoustics?.pause_count,
    volume_consistency: metrics.acoustics?.volume_consistency,
    pitch_variation_semitones: metrics.acoustics?.pitch_variation_semitones,
  }
  const s = load()
  const result = evaluate({ submission: signals, practice: s.takes.slice(-8), previousGap: s.focus })
  s.takes = [...s.takes, signals].slice(-12)
  s.focus = result.gap
  save(s)

  const feedBack = [...(heard?.strengths ?? []), ...(heard?.observations ?? [])]
  if (!feedBack.length) {
    feedBack.push(`You spoke for ${metrics.duration_seconds} seconds and got ${metrics.word_count} words out.`)
  }

  return {
    ...done,
    source,
    transcript: text,
    shown: studentFacingMetrics(metrics, []),
    feedback: { feed_back: feedBack, feed_forward: { step: listenNowFor(result.gap), why: briefFor(result.gap) } },
    hint: hintFor(result.gap, signals, heard?.observations ?? []),
    reading: { gap: result.gap, label: labelFor(result.gap), confidence: result.confidence },
  }
}

export async function invoke(name: string, body: any): Promise<unknown> {
  if (name === 'session-next') return sessionNext()
  if (name === 'sessions-complete') return sessionComplete(body)
  if (name === 'takes-process') return takesProcess(body)
  throw new Error('That is not part of this prototype.')
}
