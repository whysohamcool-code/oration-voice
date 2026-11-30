/**
 * A stand-in for the Supabase client: only the reads these screens make,
 * answered from the content files and this browser's storage.
 */
import drills from '../../content/published/drills.json'
import openers from '../../content/published/frames.json'
import { invoke, recordings, rungs } from './backend'
import { currentStreak, load } from './store'

type Row = Record<string, any>
const content = (list: object[], name: string): Row[] =>
  list.map((row, i) => ({ id: `${name}-${i}`, ...row }))

function table(name: string): Row[] {
  const s = load()
  const streak = currentStreak(s)
  switch (name) {
    case 'program_rungs': return rungs
    case 'drills': return content(drills, name)
    case 'sentence_frames': return content(openers, name)
    case 'progress': return [{ xp: s.xp, streak_count: streak, last_active_date: s.lastActive }]
    case 'cohort_leaderboard': {
      const sample = (name: string, points: number, streak_count: number) =>
        ({ student_id: name, display_name: name, points, streak_count, is_me: false })
      return [
        sample('Aditi', 100, 3),
        sample('Rohan', 60, 2),
        sample('Meera', 40, 2),
        sample('Kabir', 20, 1),
        { student_id: 'guest', display_name: 'You', points: s.xp, streak_count: streak, is_me: true },
      ].sort((a, b) => b.points - a.points || b.streak_count - a.streak_count)
    }
    default: throw new Error(`Unknown table: ${name}`)
  }
}

class Query implements PromiseLike<{ data: any; error: any }> {
  #rows: Row[]
  #one = false
  constructor(rows: Row[]) { this.#rows = rows }
  select(_columns?: string) { return this }
  order(_column: string, _options?: unknown) { return this }
  eq(column: string, value: unknown) {
    this.#rows = this.#rows.filter((r) => !(column in r) || r[column] === value)
    return this
  }
  maybeSingle() { this.#one = true; return this }
  then<A = { data: any; error: any }, B = never>(
    ok?: ((value: { data: any; error: any }) => A | PromiseLike<A>) | null,
    fail?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ) {
    const data = this.#one ? this.#rows[0] ?? null : this.#rows
    return Promise.resolve({ data, error: null as any }).then(ok, fail)
  }
}

export const supabase = {
  from: (name: string) => new Query(table(name)),
  storage: {
    from: (_bucket: string) => ({
      async upload(path: string, blob: Blob) {
        recordings.clear()
        recordings.set(path, blob)
        return { error: null as any }
      },
    }),
  },
}

export async function callFunction<T>(name: string, body?: unknown): Promise<T> {
  return (await invoke(name, body ?? {})) as T
}
