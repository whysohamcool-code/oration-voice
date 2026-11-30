<script lang="ts">
  // Two pictures: where the student is on the speaking ladder, and how their
  // own recordings have changed. A student is only ever compared with their
  // earlier self, and no direction is coloured as good or bad.
  import rungsJson from '../../content/published/rungs.json'
  import type { PracticeEntry, State } from '../lib/store'

  let { practice }: { practice: State } = $props()

  const home = $derived(rungsJson.filter((r) => r.context === 'home'))
  const here = $derived(Math.min(practice.stage, home.length - 1))
  const next = $derived(home[here + 1])
  // The same two conditions the app uses to move a student up.
  const needs = $derived(
    next
      ? [
          { label: 'Repeats on this stage', have: practice.reps, want: next.unlock_rule.min_reps_on_prev },
          { label: 'Sessions finished', have: practice.sessions, want: next.unlock_rule.min_sessions },
        ]
      : [],
  )

  type Key = 'seconds' | 'wordsPerMinute' | 'fillersPerMinute' | 'pauseRatio' | 'longestPause'
  interface Measure {
    key: Key
    title: string
    note: string
    scale: number
    unit: string
    mark?: number
  }
  const MEASURES: Measure[] = [
    { key: 'seconds', title: 'Seconds spoken', note: 'How long they kept speaking.', scale: 1, unit: 's' },
    { key: 'wordsPerMinute', title: 'Words per minute', note: 'Dashed line: most listeners follow best near 140.', scale: 1, unit: '', mark: 140 },
    { key: 'fillersPerMinute', title: 'Fillers per minute', note: 'Speech-to-text can miss “um” and “uh”.', scale: 1, unit: '' },
    { key: 'pauseRatio', title: 'Silence', note: 'Dashed line: halting past about 55%.', scale: 100, unit: '%', mark: 55 },
    { key: 'longestPause', title: 'Longest pause', note: 'The longest single stop.', scale: 1, unit: 's' },
  ]

  const W = 300
  const H = 84
  const PAD = 8
  const tidy = (n: number) => Math.round(n * 10) / 10

  function chart(m: Measure, log: PracticeEntry[]) {
    const values = log.flatMap((e) => {
      const v = e[m.key]
      return typeof v === 'number' ? [tidy(v * m.scale)] : []
    })
    if (values.length < 2) return null
    const top = Math.max(...values, m.mark ?? 0, 1) * 1.12
    const x = (i: number) => PAD + (i * (W - PAD * 2)) / (values.length - 1)
    const y = (v: number) => H - PAD - (v / top) * (H - PAD * 2)
    const change = tidy(values[values.length - 1] - values[0])
    return {
      ...m,
      values,
      points: values.map((v, i) => ({ x: x(i), y: y(v), v })),
      line: values.map((v, i) => `${x(i)},${y(v)}`).join(' '),
      markY: m.mark === undefined ? null : y(m.mark),
      first: values[0],
      latest: values[values.length - 1],
      change:
        change === 0 ? 'No change'
        : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)}${m.unit === '%' ? ' points' : m.unit}`,
    }
  }

  const charts = $derived(MEASURES.flatMap((m) => chart(m, practice.log) ?? []))
  const spokenFor = $derived(practice.log.reduce((sum, e) => sum + (e.seconds ?? 0), 0))

  // The point being looked at, as "measure:index".
  let picked = $state('')
</script>

<section class="card">
  <p class="eyebrow">Where they stand</p>
  <ol class="ladder">
    {#each rungsJson as rung, i (rung.order_index)}
      <li class:done={i < here} class:here={i === here} class:class-stage={rung.context === 'class'}>
        <span class="dot" aria-hidden="true">{i < here ? '✓' : rung.order_index}</span>
        <div>
          <b>{rung.title}</b>
          <span>
            {i < here ? 'Done' : i === here ? 'Here now' : rung.context === 'class' ? 'In class, not tracked in this demo' : 'Still ahead'}
          </span>
        </div>
      </li>
    {/each}
  </ol>
  {#if next}
    <p class="lead">To move up to “{next.title}”:</p>
    {#each needs as n (n.label)}
      <div class="need">
        <p><span>{n.label}</span><b>{Math.min(n.have, n.want)} of {n.want}</b></p>
        <div class="track" role="progressbar" aria-label={n.label} aria-valuemin="0"
             aria-valuemax={n.want} aria-valuenow={Math.min(n.have, n.want)}>
          <div class="fill" style="width: {n.want ? Math.min(100, (n.have / n.want) * 100) : 100}%"></div>
        </div>
      </div>
    {/each}
  {:else}
    <p class="lead">This is the last stage at home. The next steps happen in class.</p>
  {/if}
</section>

<section class="card">
  <p class="eyebrow">How far they have come</p>
  <p class="total">
    <b>{spokenFor}</b> seconds spoken aloud across
    {practice.log.length} saved {practice.log.length === 1 ? 'recording' : 'recordings'}
  </p>

  {#if charts.length === 0}
    <p class="fine">A change needs two recordings with the same measurement. Record one more answer.</p>
  {:else}
    {#each charts as c (c.key)}
      <figure>
        <figcaption>
          <b>{c.title}</b>
          <span>{c.change}</span>
        </figcaption>
        <p class="ends">
          First <b>{c.first}{c.unit}</b> → Latest <b>{c.latest}{c.unit}</b>
        </p>
        <svg viewBox="0 0 {W} {H}" role="group"
             aria-label="{c.title}, oldest to latest: {c.values.join(', ')}">
          <line class="base" x1="0" x2={W} y1={H - PAD} y2={H - PAD} />
          {#if c.markY !== null}
            <line class="mark" x1="0" x2={W} y1={c.markY} y2={c.markY} />
          {/if}
          <polyline points={c.line} />
          {#each c.points as p, i (i)}
            <circle class="point" cx={p.x} cy={p.y} r={picked === `${c.key}:${i}` ? 6 : 4.5} />
            <circle class="hit" cx={p.x} cy={p.y} r="13" role="button" tabindex="0"
                    aria-label="Recording {i + 1}: {p.v}{c.unit}"
                    onpointerenter={() => (picked = `${c.key}:${i}`)}
                    onfocus={() => (picked = `${c.key}:${i}`)}
                    onclick={() => (picked = `${c.key}:${i}`)}
                    onkeydown={(e) => e.key === 'Enter' && (picked = `${c.key}:${i}`)}>
              <title>Recording {i + 1}: {p.v}{c.unit}</title>
            </circle>
          {/each}
        </svg>
        <p class="fine">
          {#if picked.startsWith(`${c.key}:`)}
            {@const i = Number(picked.split(':')[1])}
            <b>Recording {i + 1}: {c.values[i]}{c.unit}.</b>
          {/if}
          {c.note}
        </p>
      </figure>
    {/each}
    <p class="fine">
      A change is not always an improvement. Questions differ and single recordings
      vary, so look for a pattern over many. These charts do not measure fear.
    </p>
  {/if}
</section>

<style>
  .ladder { list-style: none; margin: 0; padding: 0; }
  .ladder li { display: flex; gap: 12px; position: relative; padding-bottom: 16px; }
  .ladder li:not(:last-child)::before {
    content: ''; position: absolute; left: 15px; top: 32px; bottom: 0; width: 2px;
    background: var(--line);
  }
  .ladder li.done::before { background: var(--brand) !important; }
  .dot {
    flex: none; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center;
    border: 2px solid var(--line); background: var(--paper-raised); font-weight: 800; font-size: 14px;
    color: var(--ink-faint);
  }
  li.done .dot { background: var(--brand); border-color: var(--brand); color: #fff; }
  li.here .dot { background: var(--sun); border-color: var(--sun); color: var(--sun-ink); box-shadow: 0 0 0 5px var(--sun-soft); }
  li.class-stage .dot { border-style: dashed; }
  .ladder b { display: block; font-size: 15px; line-height: 1.3; }
  .ladder div span { font-size: 12.5px; color: var(--ink-faint); }
  li.here div span { color: var(--ink); font-weight: 800; }
  .lead { margin: 4px 0 10px; font-size: 14.5px; color: var(--ink-soft); }
  .need { margin-top: 10px; }
  .need p { display: flex; justify-content: space-between; margin: 0 0 6px; font-size: 14px; }
  .track { height: 10px; border-radius: 999px; background: var(--teal-soft); overflow: hidden; }
  .fill { height: 100%; border-radius: 999px; background: var(--brand); }
  .total { margin: 0 0 6px; font-size: 14.5px; color: var(--ink-soft); }
  .total b { font-family: var(--font-display); font-size: 30px; color: var(--ink); }
  figure { margin: 0; padding: 14px 0; border-top: 1px solid var(--line); }
  figcaption { display: flex; justify-content: space-between; gap: 10px; font-size: 15px; }
  figcaption span { font-size: 13px; font-weight: 700; color: var(--ink-soft); }
  .ends { margin: 4px 0 6px; font-size: 13.5px; color: var(--ink-faint); }
  .ends b { color: var(--ink); font-size: 17px; }
  svg { width: 100%; height: auto; display: block; overflow: visible; }
  .base { stroke: var(--line); stroke-width: 1; }
  .mark { stroke: var(--ink-faint); stroke-width: 1; stroke-dasharray: 4 4; }
  polyline { fill: none; stroke: var(--brand); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .point { fill: var(--brand); stroke: var(--paper-raised); stroke-width: 2; }
  .hit { fill: transparent; cursor: pointer; }
  .fine { font-size: 13px; color: var(--ink-faint); margin: 8px 0 0; }
  .fine b { color: var(--ink); }
</style>
