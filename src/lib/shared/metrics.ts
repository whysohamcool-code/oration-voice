/**
 * Objective measurements of one recording.
 *
 * Two halves, and they are measured in completely different ways.
 *
 * **From the transcript**, here, on the server, from text we produced
 * ourselves: how long, how many words, how fast, and the two kinds of word
 * that do not belong in a prepared talk. This half is authoritative — a
 * student cannot influence it without changing what they actually said.
 *
 * **From the waveform** (`Acoustics`): pauses, volume, pitch movement. None of
 * it is visible in a transcript, and a large part of what makes somebody hard
 * to listen to lives in exactly this half — a speaker who says the right words
 * at a reasonable rate but stops for four seconds every sentence, or never
 * moves off one note, reads as perfectly fine to everything above.
 *
 * That half is measured in the browser, because the phone is already holding
 * the audio and decoding it there is free (PRD §21). It arrives here as a
 * claim, so `validateAcoustics` treats it as one: every value is clamped to
 * something physically possible and cross-checked against the numbers the
 * server derived itself, and an impossible payload is dropped rather than
 * stored. The blast radius is small by design — acoustics steer coaching only,
 * and never XP, streaks or rungs, which stay server-decided (PRD F0).
 *
 * None of these numbers is a grade. PRD F4 caps the result screen at three and
 * prefers the ones that can only go up, because a student who has just spoken
 * for the first time does not need a filler-word count thrown at them.
 */

/**
 * Hesitation markers — the sound of thinking, or of nerves.
 *
 * This list is about *fluency*: the fix is a chosen pause instead of a filled
 * one. "actually" and "basically" are here because they are genuinely frequent
 * in Indian English as hesitation fillers, not because there is anything wrong
 * with the words.
 */
const HESITATIONS = [
  'um', 'umm', 'uh', 'uhh', 'er', 'erm', 'hmm',
  'you know', 'i mean', 'sort of', 'kind of',
  'basically', 'actually',
]

/**
 * "like" is counted separately, because half the time it is a verb.
 *
 * It was in the list above and matched on a word boundary, which cannot tell a
 * discourse marker from a content word. Across all seven live takes at the
 * time: **twelve fillers counted and six of them were "like"**, several of
 * those plainly the verb. One real 37-word take — *"I like the song I like all
 * songs by Daniel Caesar… other songs that I like"* — scored `filler_count: 2`,
 * and both were the verb. `fluency` is among the most frequently named gaps, so
 * this was driving real recommendations, and `filler_per_minute` is one of the
 * measures the calibration recordings are meant to set a threshold against.
 *
 * The distinction is positional and does not need a parser: as a verb, "like"
 * takes a subject immediately before it. So it counts as a filler **unless the
 * word in front of it is a personal pronoun, "that", or a modal**. "it was like
 * so cold" is a filler; "I like it" is not.
 *
 * `'d` earns its own alternative for "I'd like" and "they'd like", where the
 * contraction carries the modal.
 *
 * "actually" and "basically" have the same problem more mildly and are left
 * alone deliberately — there is no live evidence of either misfiring, and this
 * is recorded so their absence is not read as an oversight.
 */
const LIKE_IS_A_VERB = /(?:\b(?:i|we|you|they|he|she|it|that|would)|'d)\s+$/

function countLike(text: string): number {
  let count = 0
  const re = /\blike\b/g
  let hit: RegExpExecArray | null
  while ((hit = re.exec(text)) !== null) {
    if (!LIKE_IS_A_VERB.test(text.slice(0, hit.index))) count++
  }
  return count
}

/**
 * Register markers — words that belong in a conversation and not in a talk.
 *
 * This list is about *which room you are in*, and the distinction from the one
 * above is load-bearing. Saying "yaar" to a friend is not a mistake and the
 * product never calls it one; saying it in an interview costs the speaker
 * something real, and a student preparing for that room deserves to know.
 *
 * **This is not an accent judgement** (Rule 3). Nothing here is about how a
 * word is pronounced — only about which word was chosen, in a setting the
 * student is deliberately training for. Two guards keep that honest:
 *
 *  - Only unambiguous markers are listed. **Positional** Indian-English usages
 *    ("I told you only", "we are like this only") are deliberately absent:
 *    catching those needs to know where the word sat in the sentence, and a
 *    false positive there is exactly the harm Rule 3 exists to prevent.
 *  - `register_words` records which ones were actually heard, so the coaching
 *    can name the specific word rather than accusing someone of a category.
 */
const REGISTER = [
  'yaar', 'yar', 'na', 'naa', 'haan', 'han', 'arre', 'arrey',
  'matlab', 'achha', 'acha', 'bas', 'theek hai', 'thik hai', 'toh',
  'and all', 'or something', 'stuff like that', 'you guys',
]

/**
 * What the waveform says, measured in the browser (PRD §21).
 *
 * Optional everywhere. A take with no acoustics is an ordinary take — the
 * analysis can fail, be refused, or arrive impossible, and none of that is
 * allowed to cost a student their recording.
 */
export interface Acoustics {
  /** Silences long enough to be heard as a stop, not a breath. */
  pause_count: number
  longest_pause_seconds: number
  /** 0–1. Share of the recording that was silence. */
  pause_ratio: number
  /** 0–1. Share that was speech. Roughly 1 − pause_ratio. */
  speech_ratio: number
  /** Mean level of the speech, dBFS, so always negative. */
  volume_mean_db: number
  /** 0–1, where 1 is perfectly even. Read within one recording only — device
   *  gain control makes cross-recording loudness comparison meaningless. */
  volume_consistency: number
  /** Median voiced pitch. Descriptive only; nothing is judged on it. */
  pitch_median_hz: number
  /** Spread of pitch in semitones. The monotone signal — low means flat. */
  pitch_variation_semitones: number
}

export interface Metrics {
  duration_seconds: number
  word_count: number
  words_per_minute: number
  /** Hesitation markers. The stored name predates the split and is kept so
   *  every take already in the database still reads correctly. */
  filler_count: number
  filler_per_minute: number
  register_count: number
  register_per_minute: number
  /** Which register markers were actually heard, deduplicated. */
  register_words: string[]
  transcription_provider: string
  acoustics?: Acoustics | null
}

/** Normalise once, so every counter below sees the same text. */
function normalise(transcript: string): string {
  return ` ${transcript.toLowerCase().replace(/[^\w\s']/g, ' ')} `
}

function countList(text: string, list: string[]): { count: number; hits: string[] } {
  let count = 0
  const hits: string[] = []
  for (const word of list) {
    // Word boundaries so "like" does not match "likely", and multi-word
    // entries tolerate any whitespace between their parts.
    const re = new RegExp(`\\b${word.replace(/ /g, '\\s+')}\\b`, 'g')
    const found = (text.match(re) ?? []).length
    if (found > 0) {
      count += found
      hits.push(word)
    }
  }
  return { count, hits }
}

/** Hesitation markers only. First-language markers are register, not this. */
export function countFillers(transcript: string): number {
  const text = normalise(transcript)
  return countList(text, HESITATIONS).count + countLike(text)
}

/** Register markers, with the specific words heard so coaching can name them. */
export function countRegister(transcript: string): { count: number; words: string[] } {
  const { count, hits } = countList(normalise(transcript), REGISTER)
  return { count, words: hits }
}

export function countWords(transcript: string): number {
  return transcript.trim().split(/\s+/).filter(Boolean).length
}

export function computeMetrics(
  transcript: string,
  durationSeconds: number,
  provider: string,
  acoustics?: unknown,
): Metrics {
  const words = countWords(transcript)

  /**
   * How long this recording ran — checked, not believed.
   *
   * The duration arrives from the client, and every number below is computed
   * from it: words-per-minute and hesitations-per-minute both divide by it,
   * and those two decide whether `pace` or `fluency` is named as the student's
   * gap. `budget.ts` already says the principle out loud — *"the client is
   * not the authority on a number that decides a bill"* — and it was being
   * applied to the money and not to the judgement.
   *
   * The cross-check is the one `validateAcoustics` below already uses on the
   * waveform, pointed at the transcript instead: **nobody says more than about
   * five words a second.** So a claimed duration shorter than `words / 5` did
   * not measure this recording, and the words are believed over it. A browser
   * reporting zero, a stale field, a client that is not ours — all of them
   * land here instead of emerging as a confident 600 words a minute.
   *
   * It only ever raises the duration. Over-claiming is left to
   * `MAX_TAKE_SECONDS`, which refuses anything past three minutes outright.
   */
  const claimed = Math.round(durationSeconds) || 0
  const possible = words > 0 ? Math.ceil(words / 5) : 0
  const seconds = Math.max(claimed, possible, 1)
  const minutes = seconds / 60
  const fillers = countFillers(transcript)
  const register = countRegister(transcript)

  const base: Metrics = {
    duration_seconds: seconds,
    word_count: words,
    words_per_minute: Math.round(words / minutes),
    filler_count: fillers,
    filler_per_minute: Math.round((fillers / minutes) * 10) / 10,
    register_count: register.count,
    register_per_minute: Math.round((register.count / minutes) * 10) / 10,
    register_words: register.words,
    transcription_provider: provider,
  }

  return { ...base, acoustics: validateAcoustics(acoustics, base) }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const num = (v: unknown): number | null => {
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Decide whether to believe an acoustics payload.
 *
 * Two different jobs, and they are kept separate on purpose. Values that are
 * merely *extreme* get clamped, because a bad estimate of a real recording is
 * still worth something. Payloads that are *impossible* are dropped whole,
 * because a single incoherent field means the analysis did not understand the
 * audio and the rest of it cannot be trusted either.
 *
 * The cross-check that does the real work: you cannot say a hundred words in
 * two seconds of speech. Even very fast speech tops out near five words a
 * second, so any claimed speech time below `word_count / 5` is not a
 * measurement of this recording.
 */
export function validateAcoustics(raw: unknown, m: Metrics): Acoustics | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Record<string, unknown>

  const speech = num(a.speech_ratio)
  const pause = num(a.pause_ratio)
  const longest = num(a.longest_pause_seconds)
  const count = num(a.pause_count)
  if (speech === null || pause === null || longest === null || count === null) return null

  // The two shares describe the same second of audio twice; if they do not add
  // up, the frames were not counted against the recording we have.
  if (speech < 0 || speech > 1 || pause < 0 || pause > 1) return null
  if (Math.abs(speech + pause - 1) > 0.08) return null

  // A pause cannot outlast the recording, and there cannot be words with no
  // speech to carry them.
  if (longest < 0 || longest > m.duration_seconds + 1) return null
  if (m.word_count > 0 && speech <= 0) return null

  const speechSeconds = speech * m.duration_seconds
  if (m.word_count > 0 && speechSeconds < m.word_count / 5) return null

  const pitch = num(a.pitch_median_hz) ?? 0
  const spread = num(a.pitch_variation_semitones) ?? 0
  // Outside the human voice, the tracker locked onto something that was not a
  // voice. Reporting no pitch is honest; reporting 40Hz is not.
  const pitchUsable = pitch >= 50 && pitch <= 500

  return {
    pause_count: Math.round(clamp(count, 0, m.duration_seconds * 4)),
    longest_pause_seconds: Math.round(clamp(longest, 0, m.duration_seconds) * 10) / 10,
    pause_ratio: Math.round(clamp(pause, 0, 1) * 100) / 100,
    speech_ratio: Math.round(clamp(speech, 0, 1) * 100) / 100,
    volume_mean_db: Math.round(clamp(num(a.volume_mean_db) ?? -30, -90, 0) * 10) / 10,
    volume_consistency: Math.round(clamp(num(a.volume_consistency) ?? 0, 0, 1) * 100) / 100,
    pitch_median_hz: pitchUsable ? Math.round(pitch) : 0,
    pitch_variation_semitones: pitchUsable ? Math.round(clamp(spread, 0, 24) * 10) / 10 : 0,
  }
}

/**
 * Which numbers a student sees, and in what order.
 *
 * Up-only metrics first: speaking time and words spoken can only grow, so they
 * read as progress no matter how the session went.
 *
 * **The cap is gone (2026-09-25).** This returned `.slice(0, 3)` and threw the
 * rest away, on the reasoning that a student should not be handed measurements
 * of a thing they are already anxious about. The replacement principle is
 * narrower: *give the student every measurement of what they did, and do not
 * hand them a label for what they are* — Kluger & DeNisi's task/person line.
 * A number about a recording is the former.
 *
 * Every number that can read as badly keeps a `note`, because a bare figure is
 * not a measurement, it is a verdict without a scale. Where there is no honest
 * reference, the number ships without one rather than with an invented one —
 * several thresholds here have never been checked against real data.
 *
 * Two exceptions, and both are decisions rather than leftovers:
 *
 *  - **`register` is never shown.** See the comment at its tile below. It is
 *    not pampering; it is the accent prohibition, which this change does not
 *    touch.
 *  - **The `stutter` flag removes pace AND fillers.** Rate and hesitation are
 *    exactly the wrong things to put in front of someone who has told us they
 *    fear their own speech. It is a self-declared accommodation, not a default.
 */
export function studentFacingMetrics(
  m: Metrics,
  flags: string[],
): Array<{ label: string; value: string; note?: string }> {
  const out: Array<{ label: string; value: string; note?: string }> = [
    // No `note` on these two, and that is the point of their order rather than
    // an omission: both can only grow, so "more" is the whole reading and there
    // is nothing to mistake. A reference under them would invent a target for
    // numbers that do not have one.
    { label: 'Seconds spoken', value: String(m.duration_seconds) },
    { label: 'Words', value: String(m.word_count) },
  ]
  if (!flags.includes('stutter')) {
    out.push({
      label: 'Words per minute',
      value: String(m.words_per_minute),
      // The only tile whose number can be read as bad, and it was arriving
      // bare: live screens showed 49 and 76 sitting alone under the label,
      // leaving a student to guess whether that was a problem — and an anxious
      // student guesses badly. The reference is the one `hintFor` already uses
      // for `pace`, so the tile and the sentence cannot disagree; it is a
      // property of listening, not a ranking of classmates (§3 rule 4).
      note: 'most follow best near 140',
    })
  }

  /**
   * Fillers follow the `stutter` flag, exactly as pace above it does.
   *
   * `countFillers` is hesitation markers only — the list says so at the top —
   * and a count of your own hesitations is the single worst number to hand
   * somebody who has told us they fear their own speech. Everyone else sees it:
   * it is a measurement of what happened in a recording, and withholding it was
   * the layer this change removes.
   *
   * No note. The threshold this would be read against (`FILLERS_NOTABLE`, 8 per
   * minute) has never been checked against real Indian-English speech, and an
   * invented reference is worse than a bare number.
   */
  if (!flags.includes('stutter')) {
    out.push({ label: 'Filler words', value: String(m.filler_count) })
  }

  /**
   * Share of the recording that was silence, where the waveform could measure it.
   *
   * Absent on takes whose acoustics never arrived, and absence stays absence
   * rather than becoming a zero — "0% silence" would be a confident claim about
   * a recording nothing measured.
   */
  if (typeof m.acoustics?.pause_ratio === 'number') {
    out.push({
      label: 'Silence',
      value: `${Math.round(m.acoustics.pause_ratio * 100)}%`,
      // `readSubmission` calls a recording halting at 55% across three or more
      // stops, so the student is reading their number against the same line the
      // evaluator uses rather than one invented for the tile.
      note: 'halting past about 55%',
    })
  }

  /**
   * `register` is measured, stored, read by the evaluator, readable by a
   * teacher — and never shown to the student. This is the one number this
   * change deliberately did not unhide, and the reason is not protectiveness.
   *
   * Look at what the list contains: `yaar`, `na`, `haan`, `arre`, `matlab`,
   * `achha`, `bas`, `theek hai`, `toh` — thirteen of its nineteen entries are
   * Hindi. Handing a student a per-minute count of their own first language is
   * **the accent prohibition arrived at through vocabulary instead of
   * pronunciation**: "you sounded too Indian", counted. Accent is explicitly
   * out of scope for the change that unhid everything else, and §3 rule 5 is
   * untouched by it.
   *
   * For a teacher it is coaching information — "this student code-switches when
   * nervous" — rather than a verdict on how they talk, which is why it stays
   * teacher-readable. If you are here because "show every measurement" seems to
   * require this one, it does not: that principle ends where the accent rule
   * begins.
   */

  return out
}
