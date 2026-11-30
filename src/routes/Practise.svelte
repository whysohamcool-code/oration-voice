<script lang="ts">
  /**
   * Two things that help with fear: an opening line for when the mind goes
   * blank, and a short warm-up for the body and voice.
   */
  import { supabase } from '../lib/supabase'
  import type { SessionPlan } from '../lib/api'

  let { focus = null }: { focus?: SessionPlan['focus'] } = $props()

  interface Drill { id: string; title: string; say: string | null; instructions: string; skill: string }
  interface Opener { id: string; frame: string }

  type Tool = 'menu' | 'openers' | 'warmups'
  let tool = $state<Tool>('menu')
  let index = $state(0)
  let openers = $state<Opener[]>([])
  let drills = $state<Drill[]>([])

  // Warm-ups that match what the student is working on come first.
  const ordered = $derived.by(() => {
    const skills = focus?.toolSkills ?? []
    return [...drills].sort((a, b) => Number(skills.includes(b.skill)) - Number(skills.includes(a.skill)))
  })
  const count = $derived(tool === 'openers' ? openers.length : ordered.length)

  function open(next: Tool) {
    tool = next
    index = 0
  }

  async function load() {
    const [o, d] = await Promise.all([
      supabase.from('sentence_frames').select(),
      supabase.from('drills').select(),
    ])
    openers = (o.data ?? []) as Opener[]
    drills = (d.data ?? []) as Drill[]
  }

  load()
</script>

<section class="shell">
  {#if tool === 'menu'}
    <div class="card">
      <p class="eyebrow">Steady yourself</p>
      <h1 class="display">For the moment before you speak</h1>
      <p class="sub">
        Two short things for when your mind goes blank or your voice shakes.
        Nothing here is recorded.
      </p>
      <button class="tool" onclick={() => open('openers')}>
        <b>Openers</b>
        <span>A ready first line, so you are never starting from nothing.</span>
      </button>
      <button class="tool" onclick={() => open('warmups')}>
        <b>Warm-ups</b>
        <span>Breath, pauses, voice and first lines. A minute each.</span>
      </button>
    </div>
  {:else}
    <div class="card">
      <p class="eyebrow">{tool === 'openers' ? 'Openers' : 'Warm-ups'}</p>
      {#if tool === 'openers' && openers[index]}
        <h1 class="display">{openers[index].frame}</h1>
        <p class="sub">Say it out loud three times, finishing it differently each time.</p>
      {:else if tool === 'warmups' && ordered[index]}
        <h1 class="display">{ordered[index].title}</h1>
        {#if ordered[index].say}<p class="say">“{ordered[index].say}”</p>{/if}
        <p class="sub">{ordered[index].instructions}</p>
      {/if}
      <div class="row">
        <button class="btn btn-secondary" disabled={index === 0} onclick={() => (index -= 1)}>
          Previous
        </button>
        <button class="btn btn-primary grow" disabled={index >= count - 1} onclick={() => (index += 1)}>
          Next
        </button>
      </div>
      <p class="counter">{index + 1} of {count}</p>
      <button class="link-btn centred" onclick={() => open('menu')}>All practice</button>
    </div>
  {/if}
</section>

<style>
  .shell { max-width: 480px; margin: 0 auto; padding: 0 18px; }
  .tool {
    display: block; width: 100%; text-align: left; margin-top: 10px; padding: 16px 18px;
    border: 1px solid var(--line); border-radius: 18px; background: var(--paper-sunk); color: var(--ink);
  }
  .tool b { display: block; font-size: var(--text-lead, 18px); }
  .tool span { display: block; font-size: 14.5px; color: var(--ink-soft); }
  .say {
    margin: 14px 0; padding: 16px 18px; border-radius: 18px; background: var(--sun-soft);
    color: var(--sun-ink); font-family: var(--font-display); font-size: 21px; line-height: 1.3;
  }
  .row { display: flex; gap: 8px; }
  .grow { flex: 1; }
  .counter { text-align: center; font-size: 13.5px; color: var(--ink-faint); margin: 10px 0 0; }
  .centred { display: block; margin: 6px auto 0; }
</style>
