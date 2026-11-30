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
  canAdvance, choosePrompt, nextIntervalDays, sessionBudgetMinutes, speakSecondsFor,
} from './shared/scheduling.ts'
import {
  evaluate, hintFor, labelFor, toolSkillsForFocus,
  type Gap, type SubmissionSignals,
} from './shared/evaluation.ts'
import type { Acoustics } from './acoustics'
import { startingLevel, WORRIES } from './intake'
import { coachingFor } from './wording.ts'
import { geminiListen, type Heard } from './gemini'
import { geminiKey, load, logPractice, save, serverHasKey, today } from './store'
import { stripDone, transcript as liveTranscript, transcriptFailed } from './voice'

export const recordings = new Map<string, Blob>()

export const rungs = rungsJson
  .filter((r) => r.context === 'home')
  .map((r) => ({ ...r, id: `rung-${r.order_index}`, status: 'published' }))
const prompts = promptsJson.map((p, i) => ({ ...p, id: `prompt-${i}` }))
const drills = drillsJson
  .filter((d) => !d.timed)
  .map((d, i) => ({ ...d, id: `drill-${i}`, say: (d as { say?: string }).say ?? null }))

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]

function sessionNext() {
  const s = load()
  const rung = rungs[Math.min(s.stage, rungs.length - 1)]
  const momentum = s.takes.length >= 3 ? 'some' : 'none'
  // The self-check sets where the questions start; the stage reached through
  // practice can only raise it.
  const level = Math.min(3, Math.max(startingLevel(s.intake), rung.order_index))
  const worry = s.intake ? WORRIES[s.intake.worry] : null
  const atLevel = prompts.filter((p) => p.level === level)
  const pool = atLevel.length ? atLevel : prompts
  const choice = choosePrompt(pool, s.schedule, new Date())
  const prompt = prompts.find((p) => p.id === choice?.promptId) ?? pool[0]
  const gap = s.focus as Gap | null
  // Until a recording has been read, the stated worry chooses the warm-ups.
  const skills = gap ? toolSkillsForFocus(gap) : worry?.skills ?? []
  const aimed = drills.filter((d) => skills.includes(d.skill))
  const minutes = sessionBudgetMinutes(rung.order_index, momentum)
  const reframe = reframesJson.find((r) => r.worry === worry?.reframe) ?? pick(reframesJson)

  return {
    rung: { id: rung.id, order_index: rung.order_index, title: rung.title, description: rung.description },
    reps: s.reps,
    prompt: { id: prompt.id, text: prompt.text },
    promptPriorReps: s.schedule.find((e) => e.prompt_id === prompt.id)?.reps ?? 0,
    drill: pick(aimed.length ? aimed : drills),
    reframe: { worry: reframe.worry, counters: reframe.counters },
    session: { minutes, speakSeconds: speakSecondsFor(rung.order_index, momentum) },
    focus: skills.length ? { toolSkills: skills, label: gap ? labelFor(gap) : '' } : null,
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
  s.sessions += 1

  if (body.promptId) {
    const old = s.schedule.find((e) => e.prompt_id === body.promptId)
    const reps = (old?.reps ?? 0) + 1
    const due = new Date(Date.now() + nextIntervalDays(reps) * 86_400_000).toISOString()
    s.schedule = [
      ...s.schedule.filter((e) => e.prompt_id !== body.promptId),
      { prompt_id: body.promptId, reps, due_at: due },
    ]
  }

  // The product's own rule: enough repeats here AND enough sessions overall.
  const next = rungs[s.stage + 1]
  if (next && canAdvance(s.reps, s.sessions, next.unlock_rule)) {
    s.stage += 1
    s.reps = 0
  }
  save(s)

  return { xp: s.xp, xpGained: 20, streak: s.streak }
}

/** What the waveform alone can honestly say: sound and silence, never words. */
/** When the sound shows nothing to work on, these take turns. */
const SOUND_ONLY = [
  { now: 'Play it back once, all the way through.', next: 'This time, try to say one more sentence than before.' },
  { now: 'Play it back and notice one moment that sounded fine.', next: 'This time, have your first sentence ready before you begin.' },
  { now: 'Play it back as if a friend had sent it to you.', next: 'This time, end on a sentence you have chosen.' },
]

const OPENERS = [
  (words: number) => `You got ${words} words out loud. That counts.`,
  (words: number) => `${words} words, said aloud. That is practice done.`,
  (words: number) => `That was ${words} words you did not keep in your head.`,
]

function waveformOnly(seconds: number, a: Acoustics | null, speechFailed: boolean, timesBefore: number) {
  const shown: Array<{ label: string; value: string; note?: string }> = [
    { label: 'Seconds recorded', value: String(seconds) },
  ]
  let { now: step, next: why } = SOUND_ONLY[timesBefore % SOUND_ONLY.length]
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
    if (gap) ({ now: step, next: why } = coachingFor(gap, timesBefore))
  }
  const missed = speechFailed
    ? 'Speech-to-text did not work in this browser. For feedback on your words, try Google Chrome with an internet connection.'
    : 'No words were picked up.'
  const feed_back = [
    `You recorded for ${seconds} seconds. That counts.`,
    a
      ? `${missed} This is read from the sound of your recording only.`
      : `${missed} This browser could not read the sound of the recording either.`,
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

  let text = ''
  let heard: Heard | null = null
  let source = 'browser speech recognition'
  // A key typed into Settings wins; otherwise the server's, if it has one.
  const key = geminiKey()
  const useGemini = Boolean(key) || (await serverHasKey())
  if (useGemini) {
    try {
      heard = await geminiListen(blob, key, body.promptText ?? 'speak aloud')
      text = stripDone(heard.transcript)
      source = 'Gemini'
    } catch (err) {
      console.warn('Gemini failed, using the browser instead:', err)
      source = 'browser speech recognition (Gemini did not answer, so check your key)'
    }
  }
  if (!heard) text = liveTranscript()

  // A key that failed is still said out loud, or nobody would know to fix it.
  const geminiFailed = useGemini && !heard
  if (!text) {
    const note = geminiFailed
      ? ' (Gemini did not answer, so check your key)'
      : ''
    const heardBefore = load().log.filter((e) => e.words === null).length
    // No words, so only what the sound itself showed is logged.
    logPractice({
      at: new Date().toISOString(), prompt: body.promptText ?? '', source: 'waveform analysis only',
      seconds, words: null, wordsPerMinute: null, fillers: null, fillersPerMinute: null,
      pauseRatio: acoustics?.pause_ratio ?? null,
      pauses: acoustics?.pause_count ?? null,
      longestPause: acoustics?.longest_pause_seconds ?? null,
      volumeEvenness: acoustics?.volume_consistency ?? null,
      pitchSemitones: acoustics?.pitch_variation_semitones ?? null,
      focus: null, confidence: null,
    })
    return {
      ...waveformOnly(seconds, acoustics, transcriptFailed(), heardBefore),
      source: `waveform analysis${note}`,
    }
  }

  const metrics = computeMetrics(text, seconds, source, acoustics)
  const signals: SubmissionSignals = {
    words_per_minute: metrics.words_per_minute,
    filler_per_minute: metrics.filler_per_minute,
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
  logPractice({
    at: new Date().toISOString(), prompt: body.promptText ?? '', source,
    seconds: metrics.duration_seconds,
    words: metrics.word_count,
    wordsPerMinute: metrics.words_per_minute,
    fillers: metrics.filler_count,
    fillersPerMinute: metrics.filler_per_minute,
    pauseRatio: metrics.acoustics?.pause_ratio ?? null,
    pauses: metrics.acoustics?.pause_count ?? null,
    longestPause: metrics.acoustics?.longest_pause_seconds ?? null,
    volumeEvenness: metrics.acoustics?.volume_consistency ?? null,
    pitchSemitones: metrics.acoustics?.pitch_variation_semitones ?? null,
    focus: labelFor(result.gap), confidence: result.confidence,
  })

  // `s` was read before this take was logged, so these count earlier ones only.
  const coaching = coachingFor(result.gap, s.log.filter((e) => e.focus === labelFor(result.gap)).length)
  const feedBack = [...(heard?.strengths ?? []), ...(heard?.observations ?? [])]
  if (!feedBack.length) {
    feedBack.push(OPENERS[s.log.length % OPENERS.length](metrics.word_count))
  }
  const hint = hintFor(result.gap, signals, heard?.observations ?? [])

  return {
    source,
    transcript: text,
    shown: studentFacingMetrics(metrics, []),
    feedback: { feed_back: feedBack, feed_forward: { step: coaching.now, why: coaching.next } },
    // The general fallback only repeats the word count already said above.
    hint: /^You spoke for d+ seconds and got d+ words out.$/.test(hint) ? '' : hint,
    reading: { label: labelFor(result.gap), confidence: result.confidence },
  }
}

export async function invoke(name: string, body: any): Promise<unknown> {
  if (name === 'session-next') return sessionNext()
  if (name === 'sessions-complete') return sessionComplete(body)
  if (name === 'takes-process') return takesProcess(body)
  throw new Error('That is not part of this prototype.')
}
