<script lang="ts">
  import { supabase } from '../lib/supabase'
  import { session } from '../lib/session.svelte'
  import { api, messageFor, type SessionPlan } from '../lib/api'

  /**
   * The welcome, the task, and the climb.
   *
   * This screen has been rebuilt twice in opposite directions, and both
   * corrections were right about different things.
   *
   * It began as a wall: a hero, three stat chips, a five-rung ladder including
   * two class stages a student cannot do on their own, an English tile and an
   * anxiety-change card — with the microphone somewhere past the middle. So it
   * was stripped back to a bare prompt and a record button, and that went too
   * far: nothing greeted anyone, nothing said what to do, and finishing a
   * session offered nothing but starting another one. Correct, and dead.
   *
   * What was worth keeping from the wall was the sense of a journey. So the
   * climb is back — but only the stages a student can actually reach from
   * their own phone, with no locks and no "in class" rows to wait on, and the
   * whole thing sits under a greeting rather than in front of the microphone.
   */

  interface Rung {
    id: string
    order_index: number
    title: string
    description: string
    unlock_rule: { min_reps_on_prev?: number } | null
  }

  interface Props {
    onStart: (plan: SessionPlan) => void
    onPractise: () => void
    /**
     * Handed up so the tools tab can be curated without asking the server
     * again (PRD F6e). This screen already loads the plan on mount, and the
     * app is built for students paying for their data by the megabyte.
     */
    onPlan?: (plan: SessionPlan) => void
  }
  let { onStart, onPractise, onPlan }: Props = $props()

  interface NextStep {
    id: string
    student_next_step: string
    class_date: string
  }

  let rungs = $state<Rung[]>([])
  let nextStep = $state<NextStep | null>(null)
  let progress = $state<{ xp: number; streak_count: number; last_active_date: string | null } | null>(null)
  let plan = $state<SessionPlan | null>(null)
  let planError = $state<string | null>(null)
  let loading = $state(true)

  const firstName = $derived((session.profile?.display_name ?? '').split(' ')[0])

  const today = new Date().toISOString().slice(0, 10)
  const doneToday = $derived(progress?.last_active_date === today)

  /**
   * They have used up today's listening budget, so the app stops offering a
   * session rather than letting them record something it will refuse
   * (`_shared/budget.ts`).
   *
   * Deliberately worded and shaped like `doneToday` everywhere it is used: to
   * the student this is "enough for today", not a limit they have run into.
   *
   * This used to add "they are never shown how much is left, or that an amount
   * exists". Since 2026-09-25 they are — `plan.takesLeft` is rendered below.
   * The gentle wording of the *ending* is what survived; the concealment of the
   * number did not.
   */
  const restToday = $derived(plan?.restToday === true)

  /** Anything that would start a session is hidden by either. */
  const finishedForToday = $derived(doneToday || restToday)

  const currentIndex = $derived(plan?.rung.order_index ?? 1)
  // The bar a student fills is the *next* stage's entry requirement, because a
  // stage states what it costs to reach, not what it costs to leave.
  const nextRung = $derived(rungs.find((r) => r.order_index > currentIndex))
  const repsNeeded = $derived(nextRung?.unlock_rule?.min_reps_on_prev ?? 0)
  const repsDone = $derived(Math.min(plan?.reps ?? 0, repsNeeded || 1))

  /** "3 September", or "today" — a date a student reads, not an ISO string. */
  function niceDate(iso: string): string {
    const d = new Date(`${iso}T00:00:00`)
    if (iso === today) return 'today'
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
  }

  const greeting = $derived.by(() => {
    const h = new Date().getHours()
    if (h < 12) return 'Good morning'
    if (h < 17) return 'Good afternoon'
    return 'Good evening'
  })

  async function load() {
    const uid = session.profile!.id
    const [p, r, n] = await Promise.all([
      supabase.from('progress').select('xp, streak_count, last_active_date')
        .eq('student_id', uid).maybeSingle(),
      // Home stages only. A class stage is the teacher's to run and cannot be
      // started from this screen, so listing one here would only ever be a row
      // telling a student to wait.
      supabase.from('program_rungs')
        .select('id, order_index, title, description, unlock_rule')
        .eq('status', 'published').eq('context', 'home').order('order_index'),
      // The one thing that crosses from a class to a student. The view carries
      // the shaped line and nothing around it — no rubric, no teacher's note,
      // no classmate's anything — and it only holds rows once a teacher has
      // published, so this cannot show half-finished scoring.
      supabase.from('my_next_steps')
        .select('id, student_next_step, class_date')
        .order('scored_at', { ascending: false }).limit(1),
    ])
    progress = p.data ?? { xp: 0, streak_count: 0, last_active_date: null }
    rungs = (r.data ?? []) as unknown as Rung[]
    nextStep = (n.data?.[0] ?? null) as NextStep | null
    loading = false
  }

  async function loadPlan() {
    try {
      plan = await api.nextSession()
      onPlan?.(plan)
    } catch (err) {
      planError = messageFor(err)
    }
  }

  load()
  loadPlan()
</script>

<section class="shell">
  <header class="hero">
    <span class="glow" aria-hidden="true"></span>
    <!-- Three states, and the middle one matters. Cheering is for finishing a
         session — something they did. Resting is for having done enough, which
         is not an achievement and should not be celebrated at them. -->
    <img
      class="ori"
      src={doneToday ? 'ori-cheer.png' : restToday ? 'ori-rest.png' : 'ori-wave.png'}
      alt=""
    />
    <div class="hero-text">
      <p class="hi">{greeting}, {firstName}</p>
      <p class="sub">
        {#if doneToday}
          You have already spoken today. That is the hard part done.
        {:else if restToday}
          That is a good amount for one day. Coming back tomorrow is what makes
          it stick.
        {:else if (progress?.streak_count ?? 0) > 1}
          {progress?.streak_count} days in a row. Let us keep it going.
        {:else}
          One short thing to say out loud, and today counts.
        {/if}
      </p>
    </div>
  </header>

  <!--
    The streak only appears once there is one. Greeting a student who has never
    spoken with "0 day streak" hands them a scoreboard of what they have failed
    to do before they have been asked to do anything.
  -->
  {#if !loading}
    <div class="stats">
      <span class="chip"><b>{progress?.xp ?? 0}</b><span>points</span></span>
      {#if (progress?.streak_count ?? 0) > 0}
        <span class="chip"><b>{progress?.streak_count}</b><span>day streak</span></span>
      {/if}
    </div>
  {/if}

  <!--
    Today's task.

    NOTHING ON THIS SCREEN MENTIONS A TEACHER (product owner's rule, 2026-09-03).
    Not "from your teacher", not "your teacher can see". A student opening this
    app is about to speak out loud badly on purpose, and every reminder that
    somebody is on the other end of it is a reason not to press record. What
    they need to know is what to do and that it counts — the authorship of the
    task is the least useful fact about it.

    Framed as something to try rather than a report on how it went, for the same
    reason nothing here carries a level: a verdict read by an anxious student is
    a verdict whatever words surround it.
  -->
  <!-- The set task is NOT hidden by the daily take cap, because the server
       exempts assigned work from it — a student who used their own five takes
       at four o'clock can still do what they were given at eight. `restToday`
       already accounts for that (`outOfBudget` takes the open task), so when it
       is true here the task genuinely cannot be recorded and showing it with a
       dead button would read as something they are failing at. -->
  {#if plan?.task && !restToday}
    <section class="card task">
      <p class="eyebrow">Today's task{plan.session ? ` · about ${plan.session.minutes} min` : ''}</p>
      <p class="task-brief">{plan.task.brief}</p>
      <p class="task-size">
        About {plan.task.targetSeconds} seconds{plan.task.dueAt
          ? ` · by ${niceDate(plan.task.dueAt.slice(0, 10))}`
          : ''}
      </p>
      <!--
        What they are working on, and how many recordings are left today.

        Both were computed and withheld. The focus label was left off because a
        student "may learn nothing about where they are"; the count because a
        visible meter "would turn practice into a resource to spend carefully".
        Neither holds under the replacement principle — and finding out you are
        out of recordings by being refused is worse than being told. `takesLeft`
        is null when a teacher set the task, because assigned work is exempt
        from the cap and a number there would be wrong rather than unhelpful.
      -->
      {#if plan.focus?.label}
        <p class="task-focus">Working on: {plan.focus.label}</p>
      {/if}
      {#if typeof plan.takesLeft === 'number'}
        <p class="task-size">
          {plan.takesLeft} of {plan.dailyTakes ?? plan.takesLeft} recordings left today
        </p>
      {/if}
      <button class="btn btn-primary btn-block task-go" onclick={() => plan && onStart(plan)}>
        Start
      </button>
    </section>
  {/if}

  <!--
    The line that came out of the last class. One line, feed-forward, and quiet,
    because it is not a summons.
  -->
  {#if nextStep}
    <section class="card step">
      <p class="eyebrow">Something to try</p>
      <p class="step-line">{nextStep.student_next_step}</p>
      <p class="step-from">{niceDate(nextStep.class_date)}</p>
      <!--
        Said plainly rather than buried, because recordings are now read on the
        other side and a student finding that out afterwards would be a betrayal
        in a product about being watched. Phrased around what it is FOR, which
        is both the honest framing and the true one.
      -->
      <p class="step-seen">
        What you record here is used to choose what you practise next.
      </p>
    </section>
  {/if}

  <!--
    Only after the task is done. Suggesting the word work first would be
    offering a student the comfortable option before the frightening one, and
    the frightening one is the treatment.
  -->
  {#if doneToday}
    <section class="card suggest">
      <p class="eyebrow">Today is done</p>
      <h2 class="display">Grow what you have to say</h2>
      <p class="sub">
        Speaking practice builds your nerve. A few minutes on words and phrases builds
        what you say with it.
      </p>
      <button class="btn btn-primary btn-block" onclick={onPractise}>
        Words &amp; phrases →
      </button>
      {#if plan}
        <button class="link-btn again" onclick={() => onStart(plan!)}>
          or speak once more
        </button>
      {/if}
    </section>
  {/if}

  <ol class="climb" aria-label="Your stages">
    {#each rungs as r (r.id)}
      {@const done = r.order_index < currentIndex}
      {@const here = r.order_index === currentIndex}
      <li class:done class:here class:ahead={r.order_index > currentIndex}>
        <span class="node" aria-hidden="true">
          {#if done}✓{:else if here}<img src="ori-mic.png" alt="" />{:else}{r.order_index}{/if}
        </span>

        <div class="body">
          <b class="title">{r.title}</b>

          {#if here}
            <p class="desc">{r.description}</p>

            {#if repsNeeded > 0}
              <!-- Segments, not a percentage bar: three things to do reads as
                   countable, a bar reads as a fraction of something unknown. -->
              <div class="reps" aria-label="{repsDone} of {repsNeeded} towards the next stage">
                {#each Array(repsNeeded) as _, k}
                  <span class="rep" class:filled={k < repsDone}></span>
                {/each}
                <span class="reps-label">{repsDone}/{repsNeeded}</span>
              </div>
            {/if}

            <!-- How long tonight is shaped to take (PRD F3). Said out loud
                 because "about six minutes" is a decision a tired student can
                 make, and an unbounded "start" is not. It is a plan and never
                 a target: leaving after two minutes still counts. -->
            {#if plan?.session && !finishedForToday}
              <p class="session-size">About {plan.session.minutes} minutes tonight.</p>
            {/if}

            {#if plan && !finishedForToday}
              <button class="btn btn-primary btn-block go" onclick={() => onStart(plan!)}>
                Start today's task
              </button>
            {:else if planError}
              <div class="msg msg-error">{planError}</div>
            {:else if !plan}
              <p class="waiting-text">Finding something to talk about…</p>
            {/if}
          {/if}
        </div>
      </li>
    {/each}
  </ol>
</section>

<style>
  .shell { max-width: 480px; margin: 0 auto; padding: 0 20px; }

  /* ---------- hero ---------- */
  .hero {
    position: relative; display: flex; align-items: center; gap: 15px;
    padding: 10px 0 22px;
  }
  /* A little warmth behind the mascot. The screen was correct and cold. */
  .glow {
    position: absolute; left: -10px; top: -18px; width: 190px; height: 190px;
    background: radial-gradient(circle, var(--accent-glow) 0%, transparent 70%);
    pointer-events: none;
  }
  .ori {
    position: relative; width: 74px; height: 74px; border-radius: 50%;
    background: var(--teal-soft); flex: none;
  }
  .hero-text { position: relative; min-width: 0; }
  .hi {
    font-family: var(--font-display); font-size: 25px; font-weight: 500;
    margin: 0; line-height: 1.12; color: var(--ink);
  }
  .sub { font-size: 14px; color: var(--ink-soft); margin: 6px 0 0; }

  /* ---------- stats ---------- */
  .stats { display: flex; gap: 8px; margin-bottom: 20px; }
  .chip {
    flex: 1; display: flex; align-items: baseline; justify-content: center; gap: 7px;
    padding: 11px 6px; border-radius: 12px;
    border: 1px solid var(--teal-line); background: var(--teal-soft);
  }
  .chip b { font-family: var(--font-mono); font-size: 19px; color: var(--teal-ink); }
  .chip span { font-size: 11.5px; color: var(--ink-soft); }

  /* ---------- the next step from class ---------- */
  /* ---------- today's task ----------
     The brightest card on the screen, because it is the one thing on it with a
     deadline. It borrows the brand edge rather than the teal of the class line
     so the two never read as the same kind of message. */
  .task {
    margin-bottom: 20px; border-color: var(--brand-dim);
    background: linear-gradient(180deg, var(--paper-raised), var(--paper));
  }
  .task-brief {
    font-family: var(--font-display); font-size: 20px; line-height: 1.4;
    color: var(--ink); margin: 4px 0 10px; text-wrap: pretty;
  }
  .task-size { font-size: 12.5px; color: var(--ink-faint); margin: 0 0 14px; }
  /* The thing they are working on, stated as the plan rather than as a
     verdict about them. Same weight as the size line beside it. */
  .task-focus { font-size: 12.5px; color: var(--ink-faint); margin: 0 0 2px; }
  .task-go { margin: 0; }

  .step { margin-bottom: 20px; border-color: var(--teal-line); background: var(--teal-soft); }
  .step-line {
    font-family: var(--font-display); font-size: 19px; line-height: 1.4;
    color: var(--teal-ink); margin: 4px 0 10px; text-wrap: pretty;
  }
  .step-from { font-size: 12.5px; color: var(--ink-faint); margin: 0; }
  .step-seen {
    font-size: 12px; color: var(--ink-faint); margin: 8px 0 0;
    padding-top: 8px; border-top: 1px solid var(--line); line-height: 1.5;
  }

  /* ---------- the suggestion after a finished task ---------- */
  .suggest { margin-bottom: 22px; }
  .suggest .display { font-size: 23px; margin: 2px 0 8px; }
  .suggest .sub { margin: 0 0 16px; font-size: 14.5px; }
  .again { display: block; margin: 10px auto 0; color: var(--ink-faint); font-weight: 500; }

  /* ---------- the climb ---------- */
  .climb { list-style: none; padding: 0; margin: 0; }
  .climb li { display: flex; gap: 14px; position: relative; padding-bottom: 16px; }
  /* The line joining one stage to the next — what makes it read as a path
     rather than a list. */
  .climb li:not(:last-child)::before {
    content: ''; position: absolute; left: 19px; top: 42px; bottom: 0;
    width: 2px; background: var(--line); border-radius: 2px;
  }
  .climb li.done:not(:last-child)::before { background: var(--brand-dim); }

  .node {
    width: 40px; height: 40px; border-radius: 50%; flex: none;
    display: flex; align-items: center; justify-content: center;
    font-family: var(--font-mono); font-size: 14px;
    border: 2px solid var(--line); background: var(--paper-raised);
    color: var(--ink-faint); z-index: 1;
  }
  .climb li.done .node {
    background: var(--brand); border-color: var(--brand); color: #06201d; font-size: 17px;
  }
  .climb li.here .node {
    border-color: var(--brand); background: var(--teal-soft); padding: 2px;
    box-shadow: 0 0 0 4px var(--accent-glow);
  }
  .node img { width: 100%; height: 100%; border-radius: 50%; }

  .body { flex: 1; padding-top: 9px; min-width: 0; }
  .title { font-family: var(--font-display); font-weight: 500; font-size: 17px; }
  .climb li.ahead .title { color: var(--ink-faint); }
  .climb li.here .title { font-size: 21px; }
  .desc { font-size: 14.5px; color: var(--ink-soft); margin: 7px 0 13px; }

  .reps { display: flex; align-items: center; gap: 5px; margin-bottom: 15px; }
  .rep { height: 7px; width: 24px; border-radius: 999px; background: var(--line); }
  .rep.filled { background: var(--brand); }
  .session-size {
    font-size: 13px; color: var(--ink-faint); text-align: center; margin: 10px 0 8px;
  }

  .reps-label {
    font-family: var(--font-mono); font-size: 11px; color: var(--ink-faint); margin-left: 4px;
  }

  .go { font-size: 17px; padding: 15px; }
  .waiting-text { font-size: 13.5px; color: var(--ink-faint); margin: 0; }

  @media (prefers-reduced-motion: no-preference) {
    .climb li.here .node { animation: breathe 3.4s ease-in-out infinite; }
    @keyframes breathe {
      0%, 100% { box-shadow: 0 0 0 4px var(--accent-glow); }
      50%      { box-shadow: 0 0 0 9px rgba(130, 207, 202, 0.07); }
    }
  }
</style>
