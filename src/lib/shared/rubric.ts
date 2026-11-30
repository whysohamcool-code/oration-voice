/**
 * The live class rubric, and the one line a student ever sees of it.
 *
 * ── Why analytic, behaviourally anchored, four levels ──────────────────────
 *
 * A teacher scoring forty students across six groups cannot hold a global
 * impression of each one, and a single "how good was it" rating is the least
 * reproducible thing you can ask for. The rubric literature is consistent on
 * this: analytic rubrics with concrete behavioural anchors beat broad global
 * ratings for rater agreement, and three to five levels is the workable range.
 * So: separate dimensions, four levels each, and every level named by what the
 * teacher SAW rather than by a quality word.
 *
 * "Recovered after a long pause" is something two teachers can agree on.
 * "Fair" is not.
 *
 * ── Quick mode is the default, and that is a design decision ───────────────
 *
 * The acceptance criterion is fifteen seconds per student, one-handed, without
 * scrolling. Six dimensions cannot be done in fifteen seconds. Three can. Full
 * mode exists for the occasional careful pass, not for a normal class — a
 * teacher who abandons the instrument mid-class because it is too slow records
 * nothing at all, which is worse than three dimensions.
 *
 * ── What is NOT in here ────────────────────────────────────────────────────
 *
 * No dimension scores accent or nativeness, in any mode, ever. "Intelligibility"
 * means understood without strain, which is Levis's intelligibility principle:
 * the features that affect being understood are teachable and worth teaching;
 * sounding native is neither. "Getting the idea across" explicitly counts the
 * point landing in imperfect English as the point landing.
 *
 * And no level a student can read. Levels stay on the server. What reaches the
 * student is one shaped line — see `shapeNextStep`.
 */

export type Dimension =
  | 'composure'
  | 'intelligibility'
  | 'structure'
  | 'voice'
  | 'idea'
  | 'engagement'

export type Level = 1 | 2 | 3 | 4

export interface DimensionDef {
  key: Dimension
  /** What the teacher taps. Kept to one word where possible — it is a column header. */
  label: string
  /** Shown once, on the teacher's first use. Says what the dimension is NOT. */
  help: string
  /** Four things a teacher might have just watched happen, worst to best. */
  anchors: [string, string, string, string]
  /**
   * The same four, short enough to be a button.
   *
   * A teacher scoring in fifteen seconds is standing up, holding a phone in
   * one hand, and has already watched the turn — they are recognising what
   * they saw, not reading a description of it. The full anchor is what the
   * card echoes back after the tap, so the short form never has to carry the
   * whole meaning on its own.
   */
  short: [string, string, string, string]
}

/** The three that fit in fifteen seconds. */
export const QUICK: Dimension[] = ['composure', 'intelligibility', 'structure']

/** Everything, for a slower deliberate pass. */
export const FULL: Dimension[] = [...QUICK, 'voice', 'idea', 'engagement']

export const DIMENSIONS: Record<Dimension, DimensionDef> = {
  composure: {
    key: 'composure',
    label: 'Composure',
    help: 'Did they keep going? Nerves are expected — this is about recovery, not calm.',
    anchors: [
      'Stopped and could not restart',
      'Recovered after a long pause',
      'Small stumbles, kept going',
      'Steady all the way through',
    ],
    short: ['Froze', 'Long pause', 'Kept going', 'Steady'],
  },
  intelligibility: {
    key: 'intelligibility',
    label: 'Clarity',
    help: 'Could you follow it without working at it? Never about accent.',
    anchors: [
      'I could not follow most of it',
      'I had to work to follow it',
      'Clear, a few words needed re-hearing',
      'Easy to follow throughout',
    ],
    short: ['Could not follow', 'Had to work', 'Mostly clear', 'Effortless'],
  },
  structure: {
    key: 'structure',
    label: 'Shape',
    help: 'Did it go somewhere? A beginning, a middle, an end.',
    anchors: [
      'Separate sentences, no shape',
      'Started somewhere, then drifted',
      'Clear start, ended abruptly',
      'Beginning, middle and end',
    ],
    short: ['No shape', 'Drifted', 'Ended abruptly', 'Whole shape'],
  },
  voice: {
    key: 'voice',
    label: 'Voice',
    help: 'Loud enough for the back of the room, slow enough to follow.',
    anchors: [
      'Too quiet, or too fast to follow',
      'Audible up close, rushed in places',
      'Heard by most, mostly steady',
      'Heard easily, well paced',
    ],
    short: ['Not audible', 'Rushed', 'Heard by most', 'Well paced'],
  },
  idea: {
    key: 'idea',
    label: 'The point',
    help: 'Did the point land? Imperfect English that lands still lands.',
    anchors: [
      'I did not get what they meant',
      'I got part of it',
      'The point landed, with gaps',
      'The point landed clearly',
    ],
    short: ['Did not land', 'Half landed', 'Landed, gaps', 'Landed clearly'],
  },
  engagement: {
    key: 'engagement',
    label: 'The room',
    help: 'Were they speaking to people, or reciting at the floor?',
    anchors: [
      'No contact with the room at all',
      'An occasional glance up',
      'Looked up often',
      'Spoke to the room throughout',
    ],
    short: ['At the floor', 'A glance up', 'Looked up often', 'To the room'],
  },
}

export type Rubric = Partial<Record<Dimension, Level>>

const isLevel = (v: unknown): v is Level => v === 1 || v === 2 || v === 3 || v === 4

/**
 * Accept only known dimensions at known levels, and drop everything else.
 *
 * The teacher's tool works offline and syncs later, which means a rubric can
 * arrive from a client that has been sitting in localStorage across an app
 * update. Dropping unknown keys rather than rejecting the whole turn is the
 * right trade: a scored turn that partly survives beats a class's worth of
 * scoring lost to a renamed field.
 */
export function cleanRubric(input: unknown): Rubric {
  if (!input || typeof input !== 'object') return {}
  const out: Rubric = {}
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (k in DIMENSIONS && isLevel(v)) out[k as Dimension] = v
  }
  return out
}

/** A turn with no scored dimension is not a turn; it is a stray tap. */
export function isScored(rubric: Rubric): boolean {
  return Object.keys(rubric).length > 0
}

/**
 * Which dimension the next step should talk about.
 *
 * The lowest level wins, because one concrete thing to fix is worth more than
 * a survey of six. Ties break in this order deliberately: composure first,
 * because a student who freezes cannot act on advice about structure, and
 * because keeping going is the thing this whole product is treating. Clarity
 * next, since being understood is what makes the rest matter.
 */
const TIE_ORDER: Dimension[] = ['composure', 'intelligibility', 'idea', 'structure', 'voice', 'engagement']

export function weakest(rubric: Rubric): Dimension | null {
  let best: Dimension | null = null
  for (const dim of TIE_ORDER) {
    const level = rubric[dim]
    if (level === undefined) continue
    if (best === null || level < rubric[best]!) best = dim
  }
  return best
}

/**
 * One line, feed-forward, never a score.
 *
 * Hattie & Timperley's model has three parts — where am I going, how am I
 * going, where to next — and this is deliberately only the third. The student
 * has just stood up in front of a class they are frightened of. A summary of
 * how it went is a verdict; the next step is a door. They get the door.
 *
 * Every line is concrete enough to act on before the next class and small
 * enough to believe. None of them names a level, a dimension, or a comparison
 * with anybody else, because a student who can reverse-engineer their score
 * has been given the score.
 */
const NEXT_STEPS: Record<Dimension, [string, string, string, string]> = {
  composure: [
    'Next time, have your first sentence ready word for word before you stand up. Starting is the hardest part, and a first line you know cold takes it off the table.',
    'Next time, when you lose your place, take one slow breath and say your last sentence again. Repeating yourself is a normal thing speakers do, and it gets you moving.',
    'Next time, let the small pauses be. You already keep going through them — slowing down instead of pushing through will make them sound deliberate.',
    'Next time, try holding a pause for two full seconds before your main point. You are steady enough now to use silence on purpose.',
  ],
  intelligibility: [
    'Next time, take one key word from what you want to say and practise it out loud a few times at home first. One clear word anchors the whole sentence.',
    'Next time, slow down on the sentence that carries your main point. Most of being understood is giving the important part more time.',
    'Next time, put a small pause at the end of each sentence instead of running them together. That is usually the last thing between clear and effortless.',
    'Next time, try varying your pace — slower for the important part, quicker for the details. You are easy to follow, so you can play with it.',
  ],
  structure: [
    'Next time, decide on just two things to say before you start, and say them in that order. Two is enough to hold, and it stops the drift.',
    'Next time, plan how you will finish before you begin. Knowing your last line keeps the middle pointed at something.',
    'Next time, add one closing sentence that repeats your main point in different words. You have the start and the middle — the ending is the missing piece.',
    'Next time, try opening with the point instead of building up to it, and spend the rest showing why. Your shape is solid enough to rearrange.',
  ],
  voice: [
    'Next time, aim your voice at the person furthest from you. It is not about shouting; it is about deciding who you are talking to.',
    'Next time, take a breath at each full stop. It carries your voice further with no extra effort and slows you down at the same time.',
    'Next time, put a little more weight on your first and last sentences. Those are the two people remember.',
    'Next time, try dropping your volume slightly for one line to draw the room in. Your voice is doing its job — this is the next thing to play with.',
  ],
  idea: [
    'Next time, finish this sentence before you stand up: "The one thing I want them to know is…". Say that sentence first.',
    'Next time, add one example to your main point — something that actually happened to you. An example carries an idea further than an explanation.',
    'Next time, say your main point once at the start and once at the end. Twice is what makes it stick.',
    'Next time, try making a point people might disagree with. Your ideas land clearly, so they can carry more weight.',
  ],
  engagement: [
    'Next time, look up at the end of each sentence — just for a moment. You do not need to hold anyone\'s eyes, only to lift them.',
    'Next time, find one friendly face and talk to them. Speaking to one person is much easier than speaking to a room, and the room cannot tell.',
    'Next time, try moving your eyes across three different parts of the room. You are already looking up, so this is a small step.',
    'Next time, try a question to the room, even a rhetorical one. You have their attention — this is how you use it.',
  ],
}

/** When everything is at the top, there is nothing to fix. Say so, and stretch. */
const ALL_STRONG =
  'Next time, pick something harder to talk about — a topic you have not settled your own opinion on yet. You have the delivery; the challenge now is the thinking out loud.'

/**
 * Turn a rubric into the one line the student receives.
 *
 * Returns null for an unscored turn rather than inventing encouragement. A
 * student who did not speak must not be sent feedback about speaking.
 */
export function shapeNextStep(rubric: Rubric): string | null {
  return shapeNextStepFor(rubric)?.step ?? null
}

/**
 * The same line, plus the dimension it came from.
 *
 * The dimension never reaches the student — it is a rubric fact, and a student
 * who can name the dimension can reverse-engineer the level. It is stored so
 * that home practice can aim the warm-up at what the teacher actually flagged,
 * which is the difference between advice and an assignment.
 *
 * Returns null for an unscored turn rather than inventing encouragement. A
 * student who did not speak must not be sent feedback about speaking.
 */
export function shapeNextStepFor(
  rubric: Rubric,
): { step: string; dimension: Dimension } | null {
  const clean = cleanRubric(rubric)
  if (!isScored(clean)) return null

  const dim = weakest(clean)
  if (!dim) return null

  const level = clean[dim]!
  const allTop = Object.values(clean).every((l) => l === 4)
  return { step: allTop ? ALL_STRONG : NEXT_STEPS[dim][level - 1], dimension: dim }
}

/**
 * A safety net, not a filter.
 *
 * Nothing generated above can contain a number or a comparison, but the shaped
 * line is the single piece of teacher-side data that crosses to a student, so
 * it is checked on the way out rather than trusted. If this ever throws, the
 * bug is upstream — someone has started passing a teacher's free text through
 * as a next step, which is exactly what must not happen.
 */
export function isSafeForStudent(line: string): boolean {
  return (
    line.length > 0 &&
    line.length <= 400 &&
    !/\b\d\s*(\/|out of)\s*4\b/i.test(line) &&
    !/\b(score|scored|rating|rated|level|grade|marks?)\b/i.test(line) &&
    !/\b(best|worst|better than|behind|ahead of|top of the class|compared)\b/i.test(line)
  )
}
