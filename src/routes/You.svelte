<script lang="ts">
  import { supabase } from '../lib/supabase'

  interface Row {
    student_id: string
    display_name: string
    points: number
    streak_count: number
    is_me: boolean
  }

  let board = $state<Row[]>([])
  let words = $state(0)

  const me = $derived(board.find((r) => r.is_me))
  const rank = $derived(me ? board.indexOf(me) + 1 : 0)

  async function load() {
    const [b, w] = await Promise.all([
      supabase.from('cohort_leaderboard').select('student_id, display_name, points, streak_count, is_me'),
      supabase.from('vocab_bank').select('word'),
    ])
    board = (b.data ?? []) as Row[]
    words = (w.data ?? []).length
  }

  load()
</script>

<section class="shell">
  <div class="mine">
    <p><b>{me?.points ?? 0}</b><span>points</span></p>
    <p><b>{me?.streak_count ?? 0}</b><span>day streak</span></p>
    <p><b>{words}</b><span>words banked</span></p>
  </div>

  <section class="card">
    <div class="head">
      <h1>Leaderboard</h1>
      {#if rank > 0}<span class="rank">You are #{rank}</span>{/if}
    </div>
    <p class="rule">
      Ranked by showing up: 20 points for every session you finish.
      Nobody is ranked on how well they spoke.
    </p>

    <ol>
      {#each board as r, i (r.student_id)}
        <li class:me={r.is_me} class:first={i === 0} style="--i: {i}">
          <span class="pos">{i + 1}</span>
          <span class="who">
            {r.is_me ? 'You' : r.display_name}
            {#if !r.is_me}<em>sample</em>{/if}
          </span>
          {#if r.streak_count > 1}<span class="streak">{r.streak_count} days</span>{/if}
          <b>{r.points}</b>
        </li>
      {/each}
    </ol>

    <p class="fine">
      This prototype has no sign-in, so the other rows are sample classmates.
      In the full product this is your own class.
    </p>
  </section>
</section>

<style>
  .shell { max-width: 480px; margin: 0 auto; padding: 0 20px; }

  .mine { display: grid; grid-template-columns: repeat(3, 1fr); border-block: 1px solid var(--line); margin-bottom: 30px; }
  .mine p { margin: 0; padding: 16px 0 14px; }
  .mine p + p { border-left: 1px solid var(--line); padding-left: 14px; }
  .mine b {
    display: block; font-size: var(--text-display); font-weight: 500; font-family: var(--font-display); font-variation-settings: var(--soft);
    line-height: 1; font-variant-numeric: tabular-nums;
  }
  .mine span { display: block; font-size: var(--text-caption); color: var(--ink-faint); margin-top: 6px; }

  .card { border: 0; padding: 0; }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  h1 {
    margin: 0; font-size: var(--text-heading); font-weight: 600; font-family: var(--font-display); font-variation-settings: var(--soft);
    letter-spacing: -0.015em;
  }
  .rank { font-weight: 700; font-size: var(--text-ui); }
  .rule { font-size: var(--text-ui); color: var(--ink-soft); margin: 10px 0 18px; }

  ol { list-style: none; margin: 0; padding: 0; border-bottom: 1px solid var(--line); }
  li {
    display: grid; grid-template-columns: 44px 1fr auto auto; align-items: center; column-gap: 12px;
    min-height: 62px; padding: 0 12px; border-top: 1px solid var(--line);
    transition: opacity 280ms var(--ease-out), transform 280ms var(--ease-out);
    transition-delay: calc(var(--i) * 45ms);
  }
  @starting-style { li { opacity: 0; transform: translateY(8px); } }
  li.me { background: var(--ink); color: var(--paper); border-color: var(--ink); }
  .pos { font-size: var(--text-title); font-weight: 500; font-family: var(--font-display); font-variation-settings: var(--soft); font-variant-numeric: tabular-nums; }
  li.first .pos { font-weight: 600; }
  .who { grid-column: 2; font-weight: 650; min-width: 0; }
  em {
    font-style: normal; font-size: var(--text-caption); font-weight: 500; color: var(--ink-faint);
    margin-left: 8px;
  }
  .streak { grid-column: 3; font-size: var(--text-caption); color: var(--ink-faint); }
  li.me .streak { color: var(--paper); }
  li > b { grid-column: 4; min-width: 3ch; text-align: right; font-size: var(--text-lead); font-variant-numeric: tabular-nums; }
  .fine { font-size: var(--text-ui); color: var(--ink-faint); margin: 14px 0 0; }
</style>
