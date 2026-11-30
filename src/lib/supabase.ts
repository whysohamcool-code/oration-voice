/**
 * A stand-in for the Supabase client: only the calls the three student screens
 * make, answered from the published content files and this browser's storage.
 */
import drills from '../../content/published/drills.json'
import frames from '../../content/published/frames.json'
import pronunciation from '../../content/published/pronunciation.json'
import vocab from '../../content/published/vocab_sets.json'
import { invoke, recordings, rungs } from './backend'
import { load, save } from './store'

type Row = Record<string, any>
const content = (list: object[], name: string): Row[] =>
  list.map((row, i) => ({ id: `${name}-${i}`, status: 'published', ...row }))

function table(name: string): Row[] {
  const s = load()
  switch (name) {
    case 'program_rungs': return rungs
    case 'drills': return content(drills, name)
    case 'sentence_frames': return content(frames, name)
    case 'pronunciation_targets': return content(pronunciation, name)
    case 'vocab_sets': return content(vocab, name)
    case 'cohort_leaderboard': {
      const sample = (name: string, points: number, streak_count: number) =>
        ({ student_id: name, display_name: name, points, streak_count, is_me: false })
      return [
        sample('Aditi', 100, 3),
        sample('Rohan', 60, 2),
        sample('Meera', 40, 2),
        sample('Kabir', 20, 1),
        { student_id: 'guest', display_name: 'You', points: s.xp, streak_count: s.streak, is_me: true },
      ].sort((a, b) => b.points - a.points || b.streak_count - a.streak_count)
    }
    case 'vocab_bank': return s.words.map((word) => ({ word }))
    case 'progress': return [{ xp: s.xp, streak_count: s.streak, last_active_date: s.lastActive }]
    default: return []
  }
}

class Query implements PromiseLike<{ data: any; error: any }> {
  #rows: Row[]
  #one = false
  #table: string
  constructor(table: string, rows: Row[]) {
    this.#table = table
    this.#rows = rows
  }
  select(_columns?: string) { return this }
  order(_column: string, _options?: unknown) { return this }
  eq(column: string, value: unknown) {
    this.#rows = this.#rows.filter((r) => !(column in r) || r[column] === value)
    return this
  }
  limit(n: number) { this.#rows = this.#rows.slice(0, n); return this }
  maybeSingle() { this.#one = true; return this }
  async insert(_row: Row) { return { error: null as any } }
  async upsert(row: Row, _options?: unknown) {
    if (this.#table === 'vocab_bank') {
      const s = load()
      if (!s.words.includes(row.word)) s.words.push(row.word)
      save(s)
    }
    return { error: null as any }
  }
  then<A = { data: any; error: any }, B = never>(
    ok?: ((value: { data: any; error: any }) => A | PromiseLike<A>) | null,
    fail?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ) {
    const data = this.#one ? this.#rows[0] ?? null : this.#rows
    return Promise.resolve({ data, error: null as any }).then(ok, fail)
  }
}

export const supabase = {
  from: (name: string) => new Query(name, table(name)),
  storage: {
    from: (_bucket: string) => ({
      /** The recording stays in memory on this device. */
      async upload(path: string, blob: Blob, _options?: unknown) {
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
