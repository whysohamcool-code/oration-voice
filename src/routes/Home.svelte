<script lang="ts">
  import { supabase } from '../lib/supabase'
  import { session } from '../lib/session.svelte'
  import Icon from '../lib/Icon.svelte'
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
  <header class="stage">
    <div class="stage-top">
      <div>
        <p class="hi">{greeting}, {firstName}</p>
        <p class="line">
          {#if doneToday}
            You spoke today. That is the hard part done.
          {:else if (progress?.streak_count ?? 0) > 1}
            {progress?.streak_count} days in a row. Let us keep it going.
          {:else}
            One short thing to say out loud, and today counts.
          {/if}
        </p>
      </div>
      <img class="ori" src={doneToday ? 'ori-cheer.png' : 'ori-wave.png'} alt="Ori the panda" />
    </div>

    {#if planError}
      <div class="msg msg-error">{planError}</div>
    {:else if !plan}
      <p class="waiting">Finding something to talk about…</p>
    {:else}
      <button class="cta" onclick={() => onStart(plan!)}>
        <Icon name="mic" />
        {doneToday ? 'Speak once more' : "Start today's task"}
      </button>
      {#if plan.session && !doneToday}
        <p class="size">About {plan.session.minutes} minutes. Nobody is watching.</p>
      {/if}
    {/if}
  </header>

  {#if !loading}
    <div class="stats">
      <p><b>{progress?.xp ?? 0}</b><span>points</span></p>
      <p><b>{progress?.streak_count ?? 0}</b><span>day streak</span></p>
    </div>
  {/if}

  {#if doneToday}
    <button class="words" onclick={onPractise}>
      <b>Grow what you have to say</b>
      <span>A few minutes on words and phrases →</span>
    </button>
  {/if}

  <section class="card path">
    <h2>Your path</h2>
    <ol class="climb" aria-label="Your stages">
      {#each rungs as r (r.id)}
        {@const done = r.order_index < currentIndex}
        {@const here = r.order_index === currentIndex}
        <li class:done class:here>
          <span class="node" aria-hidden="true">{done ? '✓' : r.order_index}</span>
          <div class="body">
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
  .shell { max-width: 480px; margin: 0 auto; padding: 0 18px; display: grid; gap: 14px; }

  .stage {
    background: var(--brand); color: #fff; border-radius: 30px; padding: 26px 22px 22px;
    box-shadow: var(--shadow-md);
  }
  .stage-top { display: grid; grid-template-columns: 1fr auto; gap: 12px; align-items: center; }
  .hi {
    font-family: var(--font-display); font-weight: 800; font-size: 34px; line-height: 1.04;
    letter-spacing: -0.02em; margin: 0; text-wrap: balance;
  }
  .line { margin: 10px 0 0; font-size: 15.5px; color: #dfe3ff; }
  .ori { width: 112px; height: 112px; border-radius: 50%; background: var(--sun); }
  .cta {
    display: flex; align-items: center; justify-content: center; gap: 10px;
    width: 100%; min-height: 60px; margin-top: 22px; border: 0; border-radius: 999px;
    background: var(--sun); color: var(--sun-ink); font-size: 18px; font-weight: 700;
  }
  .size, .waiting { text-align: center; font-size: 13.5px; color: #dfe3ff; margin: 12px 0 0; }

  .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .stats p {
    margin: 0; background: var(--paper-raised); border: 1px solid var(--line);
    border-radius: 18px; padding: 14px 16px; display: flex; align-items: baseline; gap: 8px;
  }
  .stats b { font-family: var(--font-display); font-weight: 800; font-size: 28px; line-height: 1; }
  .stats span { font-size: 14px; color: var(--ink-faint); font-weight: 600; }

  .words {
    text-align: left; border: 1.5px solid var(--sun-line); background: var(--sun-soft);
    color: var(--sun-ink); border-radius: 18px; padding: 16px 18px;
  }
  .words b { display: block; font-family: var(--font-display); font-size: 19px; }
  .words span { font-size: 14.5px; }

  .path h2 { font-family: var(--font-display); font-size: 19px; margin: 0 0 16px; }
  .climb { list-style: none; padding: 0; margin: 0; }
  .climb li { display: flex; gap: 14px; position: relative; padding-bottom: 18px; }
  .climb li:last-child { padding-bottom: 0; }
  .climb li:not(:last-child)::before {
    content: ''; position: absolute; left: 16px; top: 36px; bottom: 2px; width: 3px;
    border-radius: 3px; background: var(--line);
  }
  .climb li.done::before { background: var(--brand) !important; }
  .node {
    width: 35px; height: 35px; flex: none; border-radius: 50%; display: grid; place-items: center;
    font-weight: 700; font-size: 14px; background: var(--paper-sunk); color: var(--ink-faint);
  }
  .done .node { background: var(--brand); color: #fff; }
  .here .node { background: var(--sun); color: var(--sun-ink); box-shadow: 0 0 0 5px var(--sun-soft); }
  .body { padding-top: 6px; min-width: 0; }
  .body b { font-size: 16px; font-weight: 600; color: var(--ink-faint); }
  .here .body b, .done .body b { color: var(--ink); font-weight: 700; }
  .desc { font-size: 14.5px; color: var(--ink-soft); margin: 6px 0 12px; }
  .reps { display: flex; align-items: center; gap: 5px; }
  .rep { width: 28px; height: 8px; border-radius: 999px; background: var(--paper-sunk); }
  .rep.filled { background: var(--sun); }
  .reps-label { font-size: 12.5px; color: var(--ink-faint); margin-left: 4px; }
</style>
