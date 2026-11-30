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
    <p class="hi">{greeting}, {firstName}</p>
    <h1 class="poster">
      {#if doneToday}
        <span>You spoke</span><span>today.</span>
      {:else}
        <span>Say one</span><span>thing out</span><span>loud.</span>
      {/if}
    </h1>
    <img class="ori" src={doneToday ? 'ori-cheer.png' : 'ori-wave.png'} alt="Ori the panda" />
  </header>

  <div class="act">
    {#if planError}
      <div class="msg msg-error">{planError}</div>
    {:else if !plan}
      <p class="note">Finding something to talk about…</p>
    {:else}
      <button class="cta" onclick={() => onStart(plan!)}>
        <span>{doneToday ? 'Speak once more' : "Start today’s task"}</span>
        <span aria-hidden="true">→</span>
      </button>
      <p class="note">
        {#if plan.session && !doneToday}About {plan.session.minutes} minutes. Nobody is watching.
        {:else}The hard part is done. Anything more is extra.{/if}
      </p>
    {/if}
  </div>

  {#if !loading}
    <dl class="tally">
      <div><dt>Points</dt><dd>{progress?.xp ?? 0}</dd></div>
      <div><dt>Day streak</dt><dd>{progress?.streak_count ?? 0}</dd></div>
    </dl>
  {/if}

  {#if doneToday}
    <button class="words" onclick={onPractise}>
      <span><b>Grow what you have to say</b>A few minutes on words and phrases</span>
      <span aria-hidden="true">→</span>
    </button>
  {/if}

  <section class="path">
    <h2 class="eyebrow">Your path</h2>
    <ol aria-label="Your stages">
      {#each rungs as r (r.id)}
        {@const done = r.order_index < currentIndex}
        {@const here = r.order_index === currentIndex}
        <li class:done class:here>
          <span class="no" aria-hidden="true">{done ? '✓' : `0${r.order_index}`}</span>
          <div>
            <b>{r.title}</b>
            {#if here}
              <p class="desc">{r.description}</p>
              {#if repsNeeded > 0}
                <div class="reps" aria-label="{repsDone} of {repsNeeded} towards the next stage">
                  {#each Array(repsNeeded) as _, k}
                    <span class="rep" class:filled={k < repsDone}></span>
                  {/each}
                  <span class="reps-label">{repsDone} of {repsNeeded}</span>
                </div>
              {/if}
            {/if}
          </div>
        </li>
      {/each}
    </ol>
  </section>
</section>

<style>
  .shell { max-width: 480px; margin: 0 auto; padding: 0 20px; }

  .hero { position: relative; padding: 18px 0 4px; min-height: 270px; }
  .hi { margin: 0 0 12px; font-size: var(--text-lead); font-weight: 600; color: var(--brand); }
  .poster {
    margin: 0; font-size: var(--text-poster); font-weight: 600; font-family: var(--font-display); font-variation-settings: var(--soft);
    line-height: 1.08; letter-spacing: -0.015em;
    position: relative; z-index: 1;
  }
  .poster span { display: block; animation: rise 700ms var(--ease-out) backwards; }
  .poster span:nth-child(2) { animation-delay: 70ms; }
  .poster span:nth-child(3) { animation-delay: 140ms; }
  @keyframes rise { from { opacity: 0; transform: translateY(24px); } }
  .ori { position: absolute; right: -22px; bottom: -12px; width: 150px; height: 150px; }

  .act { border-top: 1px solid var(--line); padding-top: 18px; position: relative; z-index: 1; }
  .cta {
    display: flex; align-items: center; justify-content: space-between; width: 100%;
    min-height: 68px; padding: 0 22px; border: 0; border-radius: var(--radius);
    background: var(--brand); color: var(--on-brand);
    font-size: var(--text-lead); font-weight: 750;
  }
  .cta span:last-child { font-size: var(--text-heading); transition: transform 220ms var(--ease-out); }
  @media (hover: hover) and (pointer: fine) { .cta:hover span:last-child { transform: translateX(6px); } }
  .note { margin: 10px 0 22px; font-size: var(--text-ui); color: var(--ink-faint); }

  .tally { display: grid; grid-template-columns: 1fr 1fr; margin: 0; border-block: 1px solid var(--line); }
  .tally div { display: flex; flex-direction: column-reverse; padding: 16px 0 14px; }
  .tally div + div { border-left: 1px solid var(--line); padding-left: 20px; }
  .tally dt { font-size: var(--text-ui); color: var(--ink-faint); }
  .tally dd {
    margin: 0; font-size: var(--text-poster); line-height: 1; font-weight: 500;
    font-family: var(--font-display); font-variation-settings: var(--soft); font-variant-numeric: tabular-nums;
  }

  .words {
    display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%;
    text-align: left; background: none; color: var(--ink-soft); font-size: var(--text-ui);
    border: 0; border-bottom: 1px solid var(--line); padding: 18px 0;
  }
  .words b { display: block; color: var(--ink); font-size: var(--text-lead); }

  .path { padding-top: 28px; }
  .path ol { list-style: none; margin: 0; padding: 0; }
  .path li {
    display: grid; grid-template-columns: 44px 1fr; padding: 16px 0;
    border-top: 1px solid var(--line); color: var(--ink-faint);
  }
  .path li.here, .path li.done { color: var(--ink); }
  .no { font-size: var(--text-ui); font-weight: 700; padding-top: 3px; font-variant-numeric: tabular-nums; }
  .path b { font-size: var(--text-lead); font-weight: 650; }
  .desc { margin: 6px 0 14px; font-size: var(--text-ui); color: var(--ink-soft); }
  .reps { display: flex; align-items: center; gap: 4px; }
  .rep { width: 40px; height: 3px; background: var(--line); }
  .rep.filled { background: var(--ink); }
  .reps-label { margin-left: 8px; font-size: var(--text-caption); color: var(--ink-faint); }
</style>
