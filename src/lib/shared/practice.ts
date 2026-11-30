/**
 * What a student actually did on the tools, weighed.
 *
 * `tool_practice` records visits. A visit is not a unit of learning — twenty
 * frames tapped through in fifteen seconds and four drills worked for eight
 * minutes are both "one visit, several items", and treating them as equal
 * would make the log flattering rather than useful. This turns rows into the
 * few numbers the loop can honestly act on.
 *
 * ── What the weight is made of, and why each part ──────────────────────────
 *
 *   **Depth.** Seconds per item, because saying a sentence out loud takes time
 *   and reading one does not. Below a few seconds an item was not practised,
 *   it was scrolled past, and the weight falls away accordingly.
 *
 *   **Substance, capped.** More items in a sitting are worth more, up to a
 *   point and then not. One enormous evening is one evening.
 *
 *   **Spacing, which dominates.** The total is built from DAYS rather than
 *   from volume: a day's work is capped at 1 whatever was done, and the window
 *   total is those day-scores against a target number of days. Five moderate
 *   days beat one heroic afternoon by a factor of five, which is the same
 *   claim the scheduler already makes about prompts (Cepeda et al. 2006;
 *   Dunlosky et al. 2013) and it would be strange for the tools to say
 *   something different.
 *
 * ── What is deliberately NOT in the weight ─────────────────────────────────
 *
 *   **Completion.** Whether they reached the end of a drill is recorded and
 *   never scored. A student who abandons the same drill three times is telling
 *   us the drill is wrong for them, which is information about the drill.
 *   Scoring it would turn it into information about the student, and then
 *   abandoning something too hard becomes a mark against them — which is how a
 *   practice log quietly becomes a compliance record.
 *
 * ── The one pattern worth naming ───────────────────────────────────────────
 *
 * `substituting` is real effort, almost none of it on what they were pointed
 * at. It is not laziness and must never be read as it: it is usually the
 * hardest thing being avoided in favour of the second hardest, which is
 * exactly what somebody frightened of speaking would do, and it is the single
 * most diagnostic pattern this data can show. The response is to ask whether
 * the aimed tool is the wrong tool — not to tell the student off.
 */

export interface PracticeRow {
  created_at: string
  tool: string
  skill?: string | null
  aimed: boolean
  items: number
  seconds: number
  /** Which frames, words or drills. Lets repetition across days be seen. */
  item_refs?: string[] | null
  completed?: boolean | null
}

export interface PracticeRead {
  /** Distinct days anything was done. What `momentum` is built from. */
  days: number
  /** 0–1. Everything they did, spacing-weighted. */
  weight: number
  /** 0–1. The part of it aimed at what they were asked to work on. */
  aimedWeight: number
  /** Where the effort actually went, by tool skill. Sums to at most `weight`. */
  bySkill: Record<string, number>
  /** Items met on more than one day — the spacing that matters most. */
  repeated: number
  /** Items begun and left, by reference. Says a drill is wrong, not a student. */
  abandoned: string[]
  /** Real effort, essentially none of it aimed. See the header. */
  substituting: boolean
}

/** Below this, an item was scrolled past rather than said out loud. */
const SECONDS_PER_ITEM_FULL = 8

/** An open tab is not eight minutes of work on one frame. */
const SECONDS_PER_ITEM_CAP = 120

/** More than this in one sitting stops adding. One evening is one evening. */
const ITEMS_PER_SITTING = 6

/** Days of solid work that count as a full fortnight's practice. */
const TARGET_DAYS = 5

/** Enough aimed work to say the advice has actually been tested. */
export const PRACTICE_TESTED = 0.35

/** Real effort at or above this, with aimed work at or below the next one. */
const SUBSTITUTION_EFFORT = 0.4
const SUBSTITUTION_AIMED = 0.1

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/**
 * One visit, as a number between 0 and 1.
 *
 * Depth and substance multiply rather than add, so that neither alone is
 * enough: forty items tapped through scores near zero, and one item stared at
 * for ten minutes scores near zero too. Practice is both.
 */
function episodeWeight(row: PracticeRow): number {
  const items = Math.max(0, Math.floor(row.items))
  if (items === 0) return 0

  const perItem = clamp(row.seconds / items, 0, SECONDS_PER_ITEM_CAP)
  const depth = clamp(perItem / SECONDS_PER_ITEM_FULL, 0, 1)
  const substance = Math.min(1, items / ITEMS_PER_SITTING)

  return depth * substance
}

const dayOf = (iso: string) => iso.slice(0, 10)

export function readToolPractice(rows: PracticeRow[]): PracticeRead {
  const usable = rows.filter((r) => r && r.items > 0 && r.seconds >= 0)

  if (usable.length === 0) {
    return {
      days: 0, weight: 0, aimedWeight: 0, bySkill: {},
      repeated: 0, abandoned: [], substituting: false,
    }
  }

  // Day scores, capped at 1 each. This is where spacing beats volume: a day
  // cannot be worth more than a day however much was crammed into it.
  const perDay = new Map<string, number>()
  const perDayAimed = new Map<string, number>()
  const bySkill: Record<string, number> = {}

  for (const row of usable) {
    const w = episodeWeight(row)
    if (w === 0) continue
    const day = dayOf(row.created_at)
    perDay.set(day, (perDay.get(day) ?? 0) + w)
    if (row.aimed) perDayAimed.set(day, (perDayAimed.get(day) ?? 0) + w)
    const skill = row.skill ?? row.tool
    bySkill[skill] = Math.round(((bySkill[skill] ?? 0) + w) * 100) / 100
  }

  const total = (m: Map<string, number>) => {
    let sum = 0
    for (const v of m.values()) sum += Math.min(1, v)
    return Math.round(clamp(sum / TARGET_DAYS, 0, 1) * 100) / 100
  }

  const weight = total(perDay)
  const aimedWeight = total(perDayAimed)

  // Which items came back on a different day. Repetition inside one sitting is
  // already counted as items; repetition ACROSS days is the thing the spacing
  // literature is about, and it is invisible without item references.
  const daysByRef = new Map<string, Set<string>>()
  for (const row of usable) {
    for (const ref of row.item_refs ?? []) {
      if (!daysByRef.has(ref)) daysByRef.set(ref, new Set())
      daysByRef.get(ref)!.add(dayOf(row.created_at))
    }
  }
  let repeated = 0
  for (const days of daysByRef.values()) if (days.size > 1) repeated += 1

  // Begun and left. Reported as references so a teacher — or a later look at
  // the content — can ask whether that particular drill is the problem.
  const abandoned = [
    ...new Set(
      usable
        .filter((r) => r.completed === false)
        .flatMap((r) => r.item_refs ?? []),
    ),
  ].sort()

  return {
    days: perDay.size,
    weight,
    aimedWeight,
    bySkill,
    repeated,
    abandoned,
    substituting: weight >= SUBSTITUTION_EFFORT && aimedWeight <= SUBSTITUTION_AIMED,
  }
}
