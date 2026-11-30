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
  .shell { max-width: 480px; margin: 0 auto; padding: 0 18px; display: grid; gap: 14px; }

  .mine {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;
    background: var(--brand); color: #fff; border-radius: 26px; padding: 20px 14px;
    box-shadow: var(--shadow-md); text-align: center;
  }
  .mine p { margin: 0; }
  .mine b { display: block; font-family: var(--font-display); font-weight: 800; font-size: 34px; line-height: 1; }
  .mine span { display: block; font-size: 13px; color: #dfe3ff; margin-top: 6px; }

  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
  h1 { font-family: var(--font-display); font-size: 26px; margin: 0; }
  .rank { font-weight: 700; color: var(--brand); font-size: 14.5px; }
  .rule { font-size: 14.5px; color: var(--ink-soft); margin: 6px 0 14px; }

  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li {
    display: flex; align-items: center; gap: 12px; padding: 12px 14px 12px 12px;
    border-radius: 16px; background: var(--paper-sunk);
    transition: opacity 260ms var(--ease-out), transform 260ms var(--ease-out);
    transition-delay: calc(var(--i) * 45ms);
  }
  @starting-style { li { opacity: 0; transform: translateY(8px); } }
  li.me { background: var(--teal-soft); box-shadow: inset 0 0 0 2px var(--brand); }
  .pos {
    width: 32px; height: 32px; flex: none; border-radius: 50%; display: grid; place-items: center;
    background: var(--paper-raised); font-weight: 700; font-size: 14px;
  }
  li.first .pos { background: var(--sun); color: var(--sun-ink); }
  .who { flex: 1; min-width: 0; font-weight: 600; }
  li.me .who { font-weight: 800; color: var(--teal-ink); }
  em {
    font-style: normal; font-size: 11.5px; font-weight: 600; color: var(--ink-faint);
    border: 1px solid var(--line); background: var(--paper-raised); border-radius: 999px;
    padding: 1px 8px; margin-left: 6px;
  }
  .streak { font-size: 12.5px; color: var(--ink-faint); }
  li > b { font-family: var(--font-display); font-size: 20px; }
  .fine { font-size: 13px; color: var(--ink-faint); margin: 14px 0 0; }
</style>
