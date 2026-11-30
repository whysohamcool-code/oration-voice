<script lang="ts">
  // What the app has measured from the practice done in this browser. These are
  // measurements of recordings, not marks. The self-check answers and the
  // reflection are not shown, and no recording or transcript is kept.
  import TeacherProgress from './TeacherProgress.svelte'
  import { currentStreak, load, type PracticeEntry } from '../lib/store'

  const state = load()
  const entries = [...state.log].reverse()
  const [latest, ...earlier] = entries
  const latestFocus = entries.find((e) => e.focus)

  const when = (at: string | null) =>
    at
      ? new Date(at).toLocaleString('en-IN', {
          day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
        })
      : 'Earlier practice'

  /** One line for a folded recording. */
  const short = (e: PracticeEntry) =>
    [
      e.seconds === null ? '' : `${e.seconds}s`,
      e.wordsPerMinute === null ? '' : `${e.wordsPerMinute} wpm`,
      e.pauseRatio === null ? '' : `${Math.round(e.pauseRatio * 100)}% silence`,
    ].filter(Boolean).join(' · ')

  /** Only what was actually measured: a missing number is left out, not shown as zero. */
  function measures(e: PracticeEntry): Array<[string, string]> {
    const all: Array<[string, number | null, (n: number) => string]> = [
      ['Seconds spoken', e.seconds, String],
      ['Words', e.words, String],
      ['Words per minute', e.wordsPerMinute, String],
      ['Filler words', e.fillers, String],
      ['Fillers per minute', e.fillersPerMinute, String],
      ['Silence', e.pauseRatio, (n) => `${Math.round(n * 100)}%`],
      ['Pauses', e.pauses, String],
      ['Longest pause', e.longestPause, (n) => `${n.toFixed(1)}s`],
      ['Volume evenness', e.volumeEvenness, (n) => `${Math.round(n * 100)}%`],
      // Zero means the pitch could not be tracked, not a flat voice.
      ['Pitch movement', e.pitchSemitones || null, (n) => `${n.toFixed(1)} semitones`],
    ]
    return all.flatMap(([label, value, show]) =>
      typeof value === 'number' ? [[label, show(value)] as [string, string]] : [],
    )
  }
</script>

{#snippet detail(e: PracticeEntry)}
  {#if e.prompt}<p class="question">{e.prompt}</p>{/if}
  <dl>
    {#each measures(e) as [label, value] (label)}
      <div><dt>{label}</dt><dd>{value}</dd></div>
    {/each}
  </dl>
  <p class="fine">
    {e.source ? `Read with ${e.source}.` : 'Saved before sources were recorded.'}
    {#if e.focus}Focus: {e.focus}{e.confidence ? `, ${e.confidence} confidence` : ''}.{/if}
  </p>
{/snippet}

<section class="card">
  <p class="eyebrow">Student in this browser</p>
  <div class="totals">
    <p><b>{state.sessions}</b><span>sessions finished</span></p>
    <p><b>{state.xp}</b><span>effort points</span></p>
    <p><b>{currentStreak(state)}</b><span>day streak</span></p>
  </div>
  {#if latestFocus}
    <p class="stage">
      Rules picked to work on: <b>{latestFocus.focus}</b>
      {#if latestFocus.confidence}<span>({latestFocus.confidence} confidence)</span>{/if}
    </p>
  {/if}
</section>

{#if entries.length === 0}
  <section class="card">
    <p>
      {state.sessions ? 'No measurements were saved from earlier practice.' : 'No practice yet.'}
      In the student view, record one answer, then come back here.
    </p>
  </section>
{:else}
  <TeacherProgress practice={state} />

  <section class="card">
    <p class="eyebrow">Latest recording · {when(latest.at)}</p>
    {@render detail(latest)}
  </section>

  {#if earlier.length}
    <section class="card">
      <p class="eyebrow">Earlier recordings · tap to open</p>
      {#each earlier as e, i (i)}
        <details>
          <summary><b>{when(e.at)}</b><span>{short(e)}</span></summary>
          {@render detail(e)}
        </details>
      {/each}
    </section>
  {/if}
{/if}

<p class="fine">
  Each number describes one recording, not the student, and none is a grade.
  Nothing scores accent. Self-check answers and reflections are not shown, and no
  recording or transcript is kept. This works only in the same browser.
</p>

<style>
  .totals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; text-align: center; }
  .totals p { margin: 0; padding: 12px 6px; background: var(--paper-sunk); border-radius: 14px; }
  .totals b { display: block; font-family: var(--font-display); font-size: 26px; line-height: 1.1; }
  .totals span { font-size: 12px; color: var(--ink-faint); }
  .stage { margin: 12px 0 0; font-size: 15px; color: var(--ink-soft); }
  details { border-top: 1px solid var(--line); }
  summary {
    display: flex; align-items: center; gap: 10px; min-height: var(--tap-min);
    cursor: pointer; font-size: 13.5px;
  }
  summary span { margin-left: auto; color: var(--ink-faint); font-size: 12.5px; text-align: right; }
  summary::after { content: '+'; font-weight: 800; color: var(--brand); }
  details[open] summary::after { content: '−'; }
  summary::-webkit-details-marker { display: none; }
  details[open] { padding-bottom: 12px; }
  .question { margin: 0 0 12px; font-weight: 700; }
  dl { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0; }
  dl div { padding: 10px 12px; background: var(--paper-sunk); border-radius: 14px; }
  dt { font-size: 12.5px; color: var(--ink-faint); }
  dd { margin: 2px 0 0; font-weight: 800; font-size: 17px; }
  .fine { font-size: 13px; color: var(--ink-faint); margin: 10px 0 0; }
</style>
