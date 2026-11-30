<script lang="ts">
  // The classroom half, as a small demo: plan an activity, score live turns,
  // and see the one line each student would receive, plus the measurements from
  // practice done in this browser. No sign-in. The class is made up, and the
  // teacher view sends nothing anywhere.
  import TeacherPractice from './TeacherPractice.svelte'
  import activitiesJson from '../../content/published/activities.json'
  import {
    DIMENSIONS, QUICK, isSafeForStudent, isScored, shapeNextStepFor, weakest,
    type Dimension, type Level, type Rubric,
  } from '../lib/shared/rubric.ts'
  import { loadClass, saveClass, type ClassMode, type ClassState } from '../lib/store'

  // Readiness says what a student can be asked to do. It is a label with
  // nothing sortable shown, and the list stays alphabetical.
  const READY = ['Not started yet', 'Still building', 'Ready for a group', 'Ready for the whole class']
  const STUDENTS = [
    { name: 'Aditi', ready: 3 }, { name: 'Farhan', ready: 1 },
    { name: 'Ishita', ready: 2 }, { name: 'Kabir', ready: 0 },
    { name: 'Meera', ready: 3 }, { name: 'Nikhil', ready: 2 },
    { name: 'Rohan', ready: 1 }, { name: 'Sana', ready: 2 },
  ]
  type Student = (typeof STUDENTS)[number]
  const byName = (a: Student, b: Student) => a.name.localeCompare(b.name)

  // Two mixed groups, dealt back and forth so neither is all beginners.
  const dealt = [...STUDENTS].sort((a, b) => b.ready - a.ready || byName(a, b))
  const GROUPS = [0, 1].map((g) => ({
    title: `Group ${g + 1}`,
    members: dealt.filter((_, i) => ([0, 1, 1, 0][i % 4]) === g).sort(byName),
  }))

  let cls = $state<ClassState>(loadClass())
  let view = $state<'class' | 'practice'>('class')
  let scoring = $state<string | null>(null)
  let draft = $state<Rubric>({})

  const activities = $derived(
    activitiesJson.filter((a) => a.suits_rungs.includes(cls.mode === 'groups' ? 4 : 5)),
  )
  const activity = $derived(activities[cls.activity] ?? activities[0])
  const lists = $derived(
    cls.mode === 'groups' ? GROUPS : [{ title: 'Whole class', members: STUDENTS }],
  )
  const spoke = $derived(STUDENTS.filter((s) => cls.turns[s.name]))
  const missed = $derived(STUDENTS.filter((s) => !cls.turns[s.name]))
  const messages = $derived(
    spoke.flatMap((s) => {
      const step = shapeNextStepFor(cls.turns[s.name])?.step
      return step && isSafeForStudent(step) ? [{ name: s.name, step }] : []
    }),
  )
  // What several turns had in common: something to plan the next lesson around.
  const thread = $derived.by(() => {
    const count = new Map<Dimension, number>()
    for (const s of spoke) {
      const turn = cls.turns[s.name]
      // A turn at the top of every scale has nothing to work on.
      if (Object.values(turn).every((l) => l === 4)) continue
      const d = weakest(turn)
      if (d) count.set(d, (count.get(d) ?? 0) + 1)
    }
    const [first, second] = [...count].sort((a, b) => b[1] - a[1])
    return first && first[1] > 1 && first[1] !== second?.[1] ? DIMENSIONS[first[0]] : null
  })

  function keep(change: Partial<ClassState>) {
    cls = { ...cls, ...change }
    saveClass($state.snapshot(cls))
  }

  function go(stage: ClassState['stage']) {
    scoring = null
    keep({ stage })
    window.scrollTo(0, 0)
  }

  function setMode(mode: ClassMode) {
    if (mode !== cls.mode) keep({ mode, activity: 0 })
  }

  function openTurn(name: string) {
    scoring = scoring === name ? null : name
    draft = { ...(cls.turns[name] ?? {}) }
  }

  function tap(dim: Dimension, level: number) {
    draft = { ...draft, [dim]: level as Level }
  }

  function saveTurn(name: string) {
    keep({ turns: { ...cls.turns, [name]: $state.snapshot(draft) } })
    scoring = null
  }

  function removeTurn(name: string) {
    const turns = { ...cls.turns }
    delete turns[name]
    keep({ turns })
    scoring = null
  }

  function startAgain() {
    keep({ stage: 'plan', mode: 'groups', activity: 0, turns: {} })
    scoring = null
    window.scrollTo(0, 0)
  }
</script>

<section class="shell">
  <div class="top card">
    <p class="eyebrow">Teacher view · demo</p>
    <h1 class="display">
      {view === 'practice' ? 'Home practice'
        : cls.stage === 'plan' ? 'Plan the class'
        : cls.stage === 'live' ? 'Class is running' : 'After class'}
    </h1>
    <p class="note">
      {view === 'practice'
        ? 'Measured from the practice done in this browser. No sign-in.'
        : 'A made-up class of eight. No sign-in, and the teacher view sends nothing.'}
    </p>
    <div class="two switch">
      <button class="pick" class:on={view === 'class'} aria-pressed={view === 'class'}
              onclick={() => (view = 'class')}>Live class</button>
      <button class="pick" class:on={view === 'practice'} aria-pressed={view === 'practice'}
              onclick={() => (view = 'practice')}>Home practice</button>
    </div>
  </div>

  {#if view === 'practice'}
    <TeacherPractice />
  {:else if cls.stage === 'plan'}
    <section class="card">
      <p class="eyebrow">How will they speak?</p>
      <div class="two">
        <button class="pick" class:on={cls.mode === 'groups'} aria-pressed={cls.mode === 'groups'}
                onclick={() => setMode('groups')} disabled={spoke.length > 0}>Small groups</button>
        <button class="pick" class:on={cls.mode === 'class'} aria-pressed={cls.mode === 'class'}
                onclick={() => setMode('class')} disabled={spoke.length > 0}>Whole class</button>
      </div>
      <p class="fine">Start in small groups until at least half the class is ready for the whole room.</p>
    </section>

    <section class="card">
      <p class="eyebrow">Activity</p>
      <div class="stack">
        {#each activities as a, i (a.title)}
          <button class="pick left" class:on={activity === a} aria-pressed={activity === a}
                  onclick={() => keep({ activity: i })}>{a.title}</button>
        {/each}
      </div>
      <ol class="steps">
        {#each activity.steps as step (step)}<li>{step}</li>{/each}
      </ol>
    </section>

    <section class="card">
      <p class="eyebrow">Your class (sample)</p>
      <ul class="roster">
        {#each STUDENTS as s (s.name)}
          <li><b>{s.name}</b><span>{READY[s.ready]}</span></li>
        {/each}
      </ul>
      <p class="fine">A label says what a student can be asked to do. It is not a score or a ranking.</p>
    </section>

    <button class="btn btn-primary btn-block" onclick={() => go('live')}>Start class</button>
  {:else if cls.stage === 'live'}
    <p class="now"><b>{activity.title}</b>. After each turn, tap the name and mark what you saw.</p>

    {#each lists as list (list.title)}
      <section class="card">
        <p class="eyebrow">{list.title}</p>
        <div class="stack">
          {#each list.members as s (s.name)}
            <button class="pick left row" class:on={scoring === s.name}
                    aria-expanded={scoring === s.name} onclick={() => openTurn(s.name)}>
              <b>{s.name}</b>
              <span>{cls.turns[s.name] ? 'Saved ✓' : 'Tap after their turn'}</span>
            </button>
            {#if scoring === s.name}
              <div class="score">
                {#each QUICK as dim (dim)}
                  <fieldset>
                    <legend>{DIMENSIONS[dim].label}</legend>
                    <p class="fine">{DIMENSIONS[dim].help}</p>
                    <div class="two">
                      {#each DIMENSIONS[dim].short as short, i (short)}
                        <button class="pick" class:on={draft[dim] === i + 1}
                                aria-pressed={draft[dim] === i + 1}
                                onclick={() => tap(dim, i + 1)}>{short}</button>
                      {/each}
                    </div>
                    {#if draft[dim]}
                      <p class="saw">{DIMENSIONS[dim].anchors[draft[dim]! - 1]}</p>
                    {/if}
                  </fieldset>
                {/each}
                <button class="btn btn-primary btn-block" disabled={!isScored(draft)}
                        onclick={() => saveTurn(s.name)}>Save turn</button>
                {#if cls.turns[s.name]}
                  <button class="link-btn" onclick={() => removeTurn(s.name)}>Remove this turn</button>
                {/if}
              </div>
            {/if}
          {/each}
        </div>
      </section>
    {/each}

    <button class="btn btn-primary btn-block" disabled={spoke.length === 0}
            onclick={() => go('after')}>Finish class</button>
    {#if spoke.length === 0}
      <button class="link-btn" onclick={() => go('plan')}>Back to the plan</button>
    {/if}
  {:else}
    <section class="card">
      <p class="eyebrow">What each student would receive</p>
      <p class="fine">One next step. No score, no level and no comparison.</p>
      <ul class="messages">
        {#each messages as m (m.name)}
          <li><b>{m.name}</b><p>{m.step}</p></li>
        {/each}
      </ul>
    </section>

    <section class="card">
      <p class="eyebrow">For the next class</p>
      {#if thread}
        <p>Several next steps are about <b>{thread.label.toLowerCase()}</b>. {thread.help}</p>
      {:else}
        <p>No single thing stood out across today’s turns.</p>
      {/if}
      {#if missed.length}
        <p><b>Not heard today:</b> {missed.map((s) => s.name).join(', ')}. They get no message.</p>
      {/if}
    </section>

    <button class="btn btn-secondary btn-block" onclick={() => go('live')}>Reopen this class</button>
    <button class="btn btn-primary btn-block" onclick={startAgain}>Start the demo class again</button>
  {/if}
</section>

<style>
  .shell { max-width: 480px; margin: 0 auto; padding: 0 18px 32px; display: grid; gap: 14px; }
  .top h1 { margin-bottom: 6px; }
  .note { margin: 0; font-size: 14.5px; color: var(--ink-soft); }
  .switch { margin-top: 14px; }
  .now { margin: 0; color: var(--ink-soft); font-size: 15px; }
  .fine { font-size: 13px; color: var(--ink-faint); margin: 8px 0 0; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .stack { display: grid; gap: 8px; }
  .pick {
    min-height: var(--tap-min); padding: 10px 14px; border-radius: 14px;
    border: 1.5px solid var(--line); background: var(--paper-raised);
    color: var(--ink); font-size: 14.5px; font-weight: 700;
  }
  .pick.on { border-color: var(--brand); background: var(--teal-soft); color: var(--teal-ink); }
  .pick:disabled:not(.on) { opacity: 0.45; cursor: not-allowed; }
  .left { text-align: left; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .row span { font-size: 12.5px; font-weight: 600; color: var(--ink-faint); }
  .steps { margin: 14px 0 0; padding-left: 20px; color: var(--ink-soft); font-size: 15px; }
  .steps li { margin-bottom: 6px; }
  .roster, .messages { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .roster li {
    display: flex; justify-content: space-between; gap: 10px; padding: 11px 14px;
    background: var(--paper-sunk); border-radius: 14px;
  }
  .roster span { font-size: 13px; color: var(--ink-soft); text-align: right; }
  .score { display: grid; gap: 14px; padding: 6px 2px 14px; }
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  legend { font-weight: 800; padding: 0; }
  fieldset .fine { margin: 0 0 8px; }
  .saw { margin: 8px 0 0; font-size: 13.5px; color: var(--teal-ink); }
  .messages { margin-top: 12px; }
  .messages li { padding: 12px 14px; background: var(--paper-sunk); border-radius: 14px; }
  .messages p { margin: 4px 0 0; font-size: 15px; }
</style>
