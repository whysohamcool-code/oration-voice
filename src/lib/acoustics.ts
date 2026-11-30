/**
 * What the recording sounds like, measured from the waveform.
 *
 * The transcript can tell you what someone said and how fast. It cannot tell
 * you that they stopped for four seconds in the middle, that they trailed off
 * to nothing at the end of every sentence, or that the whole thing sat on one
 * note — and those are a large part of what makes a person hard to listen to.
 * This is the half of the measurement that needs the audio itself.
 *
 * It runs here, in the browser, because the phone is already holding the
 * waveform and decoding it costs nothing (PRD §21). That is a deliberate
 * trade: the numbers are a *claim* by the time the server sees them, so
 * `validateAcoustics` on the server clamps them and throws out anything that
 * could not describe the recording it transcribed. They steer coaching only —
 * never XP, streaks or rungs, which stay server-decided.
 *
 * Everything here degrades to `null` rather than guessing. A device that
 * cannot decode the clip, a recording too short to say anything about, a pitch
 * tracker that finds no voice: all of those are "we did not hear enough",
 * which is a true statement, and every caller treats it as ordinary.
 *
 * PRD §21.2 lists what is actually wrong with this approach and §21.3 the
 * order worth fixing it in. The short version: this is an estimate made with
 * an energy threshold and an autocorrelation, on a phone microphone with
 * automatic gain control. It is good enough to notice a four-second pause and
 * a flat delivery. It is not good enough to compare loudness between two
 * recordings, and nothing here should ever be used to.
 */

export interface Acoustics {
  pause_count: number
  longest_pause_seconds: number
  pause_ratio: number
  speech_ratio: number
  volume_mean_db: number
  volume_consistency: number
  pitch_median_hz: number
  pitch_variation_semitones: number
}

/** 20ms frames. Short enough to catch a real pause boundary, long enough that
 *  a single plosive does not read as speech. */
const FRAME_MS = 20
const RATE = 16000
const FRAME = (RATE * FRAME_MS) / 1000

/** A silence has to last this long to be a pause rather than a breath. Below
 *  about half a second a listener does not experience a stop at all. */
const PAUSE_SECONDS = 0.5

/** How many frames of the other thing it takes to change our mind. Three
 *  frames of hangover stops a clipped consonant from splitting one phrase
 *  into two. */
const HANGOVER = 3

/** Nothing useful can be said about a clip this short. */
const MIN_SECONDS = 2

export async function analyse(blob: Blob): Promise<Acoustics | null> {
  try {
    const samples = await decode(blob)
    if (!samples || samples.length < RATE * MIN_SECONDS) return null
    return measure(samples)
  } catch {
    // An unsupported codec, a browser without OfflineAudioContext, a clip that
    // decodes to nothing. None of these is worth a word to the student.
    return null
  }
}

/**
 * Decode to mono at a known rate.
 *
 * `decodeAudioData` resamples to the context's rate, which is why the context
 * is created at 16kHz — everything downstream can then assume one number of
 * samples per second instead of carrying the device's rate around.
 */
async function decode(blob: Blob): Promise<Float32Array | null> {
  const Ctx = window.OfflineAudioContext ?? (window as unknown as {
    webkitOfflineAudioContext?: typeof OfflineAudioContext
  }).webkitOfflineAudioContext
  if (!Ctx) return null

  const ctx = new Ctx(1, RATE, RATE)
  const buffer = await ctx.decodeAudioData(await blob.arrayBuffer())
  if (buffer.length === 0) return null

  if (buffer.numberOfChannels === 1) return buffer.getChannelData(0)

  // Fold to mono rather than picking a channel: a phone that records stereo
  // usually has one near-silent side, and choosing wrong would read as a very
  // quiet speaker.
  const out = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < out.length; i += 1) out[i] += data[i] / buffer.numberOfChannels
  }
  return out
}

function measure(samples: Float32Array): Acoustics | null {
  const frames = Math.floor(samples.length / FRAME)
  if (frames < 10) return null

  // --- level per frame -------------------------------------------------------
  const db = new Float32Array(frames)
  for (let f = 0; f < frames; f += 1) {
    let sum = 0
    const start = f * FRAME
    for (let i = 0; i < FRAME; i += 1) sum += samples[start + i] ** 2
    const rms = Math.sqrt(sum / FRAME)
    // Floor at -90dB so a digitally silent frame does not become -Infinity and
    // poison every average downstream.
    db[f] = rms > 1e-5 ? 20 * Math.log10(rms) : -90
  }

  /**
   * Where speech starts, decided per recording.
   *
   * A fixed threshold cannot work: the same student records in a silent room
   * one night and beside a television the next. So the floor is read off this
   * recording — the quietest twentieth is the room — and speech is whatever
   * sits a clear margin above it. The second term stops a very loud room from
   * swallowing the speaker: nothing more than 35dB below the loudest moment
   * counts as silence either way.
   *
   * That reasoning has one assumption hiding in it, and it is wrong often
   * enough to matter: it takes for granted that the recording *contains* some
   * silence to read the floor off. A student who starts talking straight away
   * and does not stop has none, so the "floor" lands inside their own voice,
   * the threshold lands above it, and every frame reads as silence — and the
   * analyser used to return nothing at all for them. That is the fluent
   * student, the one who most looks like the product working, going silently
   * unmeasured (found by `verify-acoustics`, 2026-09-04).
   *
   * So a narrow recording is treated as a separate case. Narrow means the
   * levels never separate into two groups, which is true of a talk with no
   * pauses and equally true of an empty room, and no threshold can tell those
   * apart because the difference is not one of level. Periodicity can: a voice
   * repeats itself at its pitch and a room does not, so the pitch tracker
   * arbitrates. Found a voice, and the whole clip is speech; found none, and
   * we heard nothing, which stays `null`.
   */
  const sorted = Float32Array.from(db).sort()
  const floor = sorted[Math.floor(frames * 0.05)]
  const peak = sorted[frames - 1]

  const SEPARATION = 12
  const uniform = peak - floor < SEPARATION
  if (uniform && !trackPitch(samples, new Uint8Array(frames).fill(1))) return null
  const threshold = uniform ? -Infinity : Math.max(floor + 8, peak - 35)

  // --- speech / silence, with hangover --------------------------------------
  const voiced = new Uint8Array(frames)
  let state = 0
  let run = 0
  for (let f = 0; f < frames; f += 1) {
    const now = db[f] > threshold ? 1 : 0
    if (now === state) {
      run = 0
    } else {
      run += 1
      if (run >= HANGOVER) {
        state = now
        run = 0
        // Backfill the frames we spent deciding, so a boundary lands where the
        // sound actually changed rather than three frames late.
        for (let b = Math.max(0, f - HANGOVER + 1); b <= f; b += 1) voiced[b] = state
      }
    }
    voiced[f] = state
  }

  let speechFrames = 0
  for (let f = 0; f < frames; f += 1) speechFrames += voiced[f]
  if (speechFrames === 0) return null

  // --- pauses ----------------------------------------------------------------
  //
  // Only the silences *between* speech count. The gap before someone starts is
  // them finding their nerve, and the gap after is them not knowing how to
  // stop the recording; neither is a pause in a talk, and counting them would
  // punish exactly the most nervous students.
  let first = 0
  while (first < frames && !voiced[first]) first += 1
  let last = frames - 1
  while (last > first && !voiced[last]) last -= 1

  const minPauseFrames = Math.round((PAUSE_SECONDS * 1000) / FRAME_MS)
  let pauseCount = 0
  let longest = 0
  let gap = 0
  for (let f = first; f <= last; f += 1) {
    if (!voiced[f]) {
      gap += 1
      continue
    }
    if (gap >= minPauseFrames) {
      pauseCount += 1
      longest = Math.max(longest, gap)
    }
    gap = 0
  }

  const speechRatio = speechFrames / frames

  // --- volume ----------------------------------------------------------------
  //
  // Read only within this recording. Automatic gain control on a phone
  // microphone makes the absolute level meaningless across sessions, so what
  // is worth knowing is whether they held a level — a speaker who fades at the
  // end of every sentence is hard to follow however loudly they started.
  let mean = 0
  for (let f = 0; f < frames; f += 1) if (voiced[f]) mean += db[f]
  mean /= speechFrames

  const consistency = evenness(db, voiced, frames)

  const pitch = trackPitch(samples, voiced)

  return {
    pause_count: pauseCount,
    longest_pause_seconds: round((longest * FRAME_MS) / 1000, 1),
    pause_ratio: round(1 - speechRatio, 2),
    speech_ratio: round(speechRatio, 2),
    volume_mean_db: round(mean, 1),
    volume_consistency: round(consistency, 2),
    pitch_median_hz: pitch ? Math.round(pitch.median) : 0,
    // Zero means "no voice was found", and every reader downstream depends on
    // that — a flat verdict handed to a student whose recording was merely too
    // noisy to track would be a lie, and it would land on the students
    // recording in crowded houses. Which makes zero a sentinel, and a sentinel
    // must not also be a legitimate measurement: a genuinely unmoving voice
    // rounds to 0.0 and would then be read as unmeasured — the flattest
    // delivery there is becoming the one delivery that can never be mentioned.
    // A tracked pitch therefore never reports less than a tenth of a semitone,
    // which is far below anything this method can resolve anyway.
    pitch_variation_semitones: pitch ? Math.max(0.1, round(pitch.semitones, 1)) : 0,
  }
}

/**
 * Did they hold a level, or did the voice fall away?
 *
 * The first version of this took the standard deviation of the level across
 * every speech frame, and it measured the wrong thing. Ordinary speech is
 * *inherently* uneven frame to frame — a stressed vowel and an unstressed one
 * are 10dB apart in anybody's mouth — so the spread mostly reported how
 * speech-like the signal was. Run against real recorded speech it called a
 * perfectly level voice uneven (0.28, under the line that triggers coaching),
 * and against a synthetic voice built to die away at the end of every sentence
 * it said 0.48, which is fine. Anti-correlated with the truth, in other words,
 * and it would have told steady speakers to fix a problem they did not have
 * while missing the ones who do.
 *
 * So measure the actual complaint instead. "Their voice drops away towards the
 * end of the sentence" is a claim about *shape*: the end of a phrase is
 * quieter than its beginning. Compare the two directly, phrase by phrase, and
 * phonetic jitter cancels out because it is present at both ends.
 *
 * Two things count as uneven, and the worse one wins:
 *  - **fade** — how far, on average, a phrase falls from its own start to its
 *    own end. Every speaker declines a little; a couple of dB is the natural
 *    shape of a sentence and reads as even here.
 *  - **swing** — how much whole phrases differ from each other, which is the
 *    speaker who starts each sentence at a different volume.
 */
function evenness(db: Float32Array, voiced: Uint8Array, frames: number): number {
  /** Below this a "phrase" is a word or a cough, and its shape means nothing. */
  const MIN_RUN = Math.round(600 / FRAME_MS)
  /** A phrase that falls this far from start to end has dropped away entirely;
   *  that is where evenness reads 0. */
  const FULL = 14

  const runs: Array<[number, number]> = []
  let open = -1
  for (let f = 0; f <= frames; f += 1) {
    const on = f < frames && voiced[f] === 1
    if (on && open < 0) open = f
    else if (!on && open >= 0) {
      runs.push([open, f - 1])
      open = -1
    }
  }

  const drops: number[] = []
  const levels: number[] = []
  for (const [a, b] of runs) {
    const len = b - a + 1
    if (len < MIN_RUN) continue
    const w = Math.max(3, Math.round(len * 0.3))
    const avg = (from: number, to: number) => {
      let s = 0
      for (let f = from; f <= to; f += 1) s += db[f]
      return s / (to - from + 1)
    }
    drops.push(avg(a, a + w - 1) - avg(b - w + 1, b))
    levels.push(avg(a, b))
  }

  // One unbroken phrase is the commonest shape of all — a talk with no pauses
  // in it — and it still has a start and an end, so it still has a fade. Only
  // when there is no phrase long enough to have a shape is there nothing to
  // say, and an even reading is the honest default there: we did not see
  // unevenness, which is not the same as seeing evenness, but it is the answer
  // that does not invent a problem to coach.
  if (drops.length === 0) return 1

  const fade = drops.reduce((s, d) => s + d, 0) / drops.length
  let swing = 0
  if (levels.length > 1) {
    const m = levels.reduce((s, l) => s + l, 0) / levels.length
    swing = Math.sqrt(levels.reduce((s, l) => s + (l - m) ** 2, 0) / levels.length)
  }

  return round(Math.max(0, 1 - Math.max(fade, swing) / FULL), 2)
}

/**
 * Pitch, and more importantly how much it moves.
 *
 * Autocorrelation on a half-rate copy of the signal — good enough to answer
 * "did this stay on one note", which is the only question asked of it. The
 * absolute median is stored as description and nothing is ever judged on it:
 * voices differ, and a low voice is not a worse voice.
 *
 * Variation is reported as the interquartile spread in **semitones** rather
 * than hertz, because 20Hz of movement is a lot for a low voice and very
 * little for a high one, and because the tracker's absolute accuracy is much
 * worse than its consistency. Quartiles rather than the full range so one
 * octave-halving error cannot define the result.
 */
function trackPitch(samples: Float32Array, voiced: Uint8Array): { median: number; semitones: number } | null {
  // Half rate: a pitch this coarse does not need 16kHz, and dropping to 8k
  // quarters the work on a phone that has other things to do.
  const rate = RATE / 2
  const half = new Float32Array(Math.floor(samples.length / 2))
  for (let i = 0; i < half.length; i += 1) half[i] = (samples[i * 2] + samples[i * 2 + 1]) / 2

  const window = 320 // 40ms at 8kHz — two periods of the lowest voice we look for
  const minLag = Math.floor(rate / 400)
  const maxLag = Math.floor(rate / 70)
  const found: number[] = []

  // Every third speech frame. The statistic wants a spread, not a contour, and
  // a third of the frames is plenty of samples for a quartile.
  for (let f = 0; f < voiced.length; f += 3) {
    if (!voiced[f]) continue
    const start = Math.floor((f * FRAME) / 2)
    if (start + window >= half.length) break

    let energy = 0
    for (let i = 0; i < window; i += 1) energy += half[start + i] ** 2
    if (energy < 1e-6) continue

    // Normalised, so that lags are compared on shape rather than on how much
    // signal happens to sit under them. The unnormalised version quietly
    // favours whichever lag lands on the louder part of the window.
    const corr = new Float32Array(maxLag + 1)
    for (let lag = minLag; lag <= maxLag; lag += 1) {
      let sum = 0
      let lagEnergy = 0
      for (let i = 0; i < window; i += 1) {
        sum += half[start + i] * half[start + i + lag]
        lagEnergy += half[start + i + lag] ** 2
      }
      corr[lag] = lagEnergy > 1e-9 ? sum / Math.sqrt(energy * lagEnergy) : 0
    }

    let bestLag = 0
    for (let lag = minLag; lag <= maxLag; lag += 1) if (corr[lag] > corr[bestLag] || bestLag === 0) bestLag = lag

    // Octave correction, and it is not optional.
    //
    // A voice repeats at its period and *also* at twice it, three times it, and
    // so on — the correlation at 2T is nearly as strong as at T, so noise
    // decides which one wins and the tracker reports a note an octave down
    // whenever it loses. Scattered through a recording that reads as a voice
    // leaping about by an octave: a signal built as one unbroken note measured
    // 12.2 semitones of movement, which is the entire range the product uses to
    // tell a monotone delivery from a lively one. Taking quartiles was supposed
    // to survive this and could not, because the errors are not rare.
    //
    // So prefer the *shortest* period that explains the signal nearly as well.
    // A true half-period does not correlate at all, so this cannot halve a real
    // pitch; a sub-harmonic does, so it is caught.
    const peak = corr[bestLag]
    for (let lag = minLag; lag < bestLag; lag += 1) {
      if (corr[lag] >= peak * 0.9 && corr[lag] > corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
        bestLag = lag
        break
      }
    }

    // Clarity gate: an unvoiced frame correlates with itself weakly at every
    // lag, and taking its argmax anyway is how a pitch tracker invents notes.
    if (bestLag > 0 && corr[bestLag] > 0.5) found.push(rate / bestLag)
  }

  if (found.length < 8) return null
  found.sort((a, b) => a - b)
  const at = (q: number) => found[Math.min(found.length - 1, Math.floor(found.length * q))]
  const q1 = at(0.25)
  const q3 = at(0.75)
  return { median: at(0.5), semitones: q1 > 0 ? 12 * Math.log2(q3 / q1) : 0 }
}

function round(n: number, places: number): number {
  const f = 10 ** places
  return Math.round(n * f) / f
}
