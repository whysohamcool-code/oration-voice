<script lang="ts">
  import { supabase } from '../lib/supabase'
  import { session } from '../lib/session.svelte'
  import { messageFor } from '../lib/api'

  /**
   * `onClose` is optional because this is a tab now, not a screen you were sent
   * to. Its own menu is the destination, so there is nothing to go "back" from.
   */
  interface Props {
    onClose?: () => void
    /**
     * What the student is working on, from the plan the welcome screen already
     * loaded (PRD F6e). Decides which tools are shown first.
     *
     * Null is ordinary and means "show everything" — which is the right
     * default for a student nobody knows anything about yet.
     */
    focus?: { toolSkills: string[] } | null
  }
  let { onClose, focus = null }: Props = $props()

  type Tool = 'menu' | 'vocab' | 'frames' | 'clarity' | 'warmups'
  let tool = $state<Tool>('menu')
  let error = $state<string | null>(null)

  /**
   * The shelf, and which gaps each thing on it speaks to.
   *
   * Curation is a presentation rule and never a permission one: nothing here
   * is locked, nothing is earned, and everything is two taps away at worst.
   * The argument for doing it at all is simple — the student who most needs
   * the articulation tool is the least likely person to go looking for it.
   */
  const TOOLS = [
    {
      key: 'vocab' as const,
      title: 'New words, out loud',
      blurb: 'Learn a word by saying a sentence with it — not by memorising it.',
      skills: ['vocabulary', 'register', 'length'],
    },
    {
      key: 'frames' as const,
      title: 'Sentence starters',
      blurb: 'Ready-made openings, so you are not building a sentence from nothing.',
      skills: ['structure', 'fluency'],
    },
    {
      key: 'clarity' as const,
      title: 'Being understood',
      blurb: 'Small things that make you easier to follow. Nothing about your accent.',
      skills: ['clarity', 'pace'],
    },
    {
      // Skills left empty: this one earns its place by whether any drill
      // actually matches, which is a better question than a hardcoded list.
      key: 'warmups' as const,
      title: 'Short warm-ups',
      blurb: 'A minute each, said out loud. The quickest thing here.',
      skills: [] as string[],
    },
  ]

  // --- warm-up drills --------------------------------------------------------
  interface Drill { id: string; title: string; say: string | null; instructions: string; skill: string }
  let drills = $state<Drill[]>([])
  let drillIndex = $state(0)

  const aimedDrills = $derived(
    focus ? drills.filter((d) => focus!.toolSkills.includes(d.skill)) : [],
  )

  /**
   * How well a shelf matches, as a position rather than a yes.
   *
   * `toolSkills` is ordered and says so: `GAP_TOOLS` in evaluation.ts is
   * documented as "the first is what the session offers when it has room for
   * only one". Nothing read that order until 2026-09-09 — every consumer used
   * `.includes()`, which is set membership — so `pace` (pace, pause) and
   * `fluency` (pause, pace) curated identically despite being deliberately
   * different: the fix for filler words is a *chosen pause* instead of a
   * filled one, so pause leads for fluency and the direct tool leads for pace.
   *
   * Lower is better. `Infinity` means this shelf does not match at all.
   */
  const rankOf = (skills: string[]) => {
    if (!focus) return Infinity
    let best = Infinity
    for (const sk of skills) {
      const at = focus.toolSkills.indexOf(sk)
      if (at !== -1 && at < best) best = at
    }
    return best
  }

  const curated = $derived.by(() => {
    if (!focus) return TOOLS
    const ranked = TOOLS
      .map((t) => ({
        tool: t,
        // Warm-ups earn their place by whether any drill actually matches, so
        // they rank by the best-matching drill rather than by a skills list
        // they deliberately do not have.
        rank: t.key === 'warmups'
          ? Math.min(...aimedDrills.map((d) => rankOf([d.skill])), Infinity)
          : rankOf(t.skills),
      }))
      .filter((r) => r.rank !== Infinity)
      .sort((a, b) => a.rank - b.rank)
    // Everything, rather than nothing, when the focus matches no tool we have.
    // An empty shelf would read as being locked out of the one tab that is
    // always supposed to be available.
    return ranked.length > 0 ? ranked.map((r) => r.tool) : TOOLS
  })

  const rest = $derived(TOOLS.filter((t) => !curated.some((c) => c.key === t.key)))
  let showAll = $state(false)

  /** The drills this screen offers: the aimed ones when there are any. */
  const shownDrills = $derived(aimedDrills.length > 0 ? aimedDrills : drills)

  // --- vocabulary in context -------------------------------------------------
  // A word is practised inside a spoken sentence, never on its own. Isolated
  // memorisation is precisely what does not survive into speech.
  interface Word { word: string; hint: string; example: string }
  let words = $state<Word[]>([])
  let wordIndex = $state(0)
  let sentence = $state('')
  let savedWords = $state<string[]>([])
  let saving = $state(false)
  const currentWord = $derived(words[wordIndex])

  // --- sentence frames -------------------------------------------------------
  interface Frame { id: string; frame: string }
  let frames = $state<Frame[]>([])
  let frameIndex = $state(0)

  // --- clarity ---------------------------------------------------------------
  interface Target { id: string; feature: string; why_it_affects_clarity: string; practice: string | null }
  let targets = $state<Target[]>([])
  let targetIndex = $state(0)

  let loaded = $state(false)

  // --- writing down that this happened ---------------------------------------
  //
  // Tool work used to leave no trace at all, so a fortnight of daily word work
  // read to the loop exactly like a fortnight of avoidance — the wrong reading
  // of the two students it most matters to be right about.
  //
  // What is recorded is what the app honestly knows: which tool, how much was
  // done, how long it took, and whether this was one of the tools it had
  // offered. Never the gap — this screen is deliberately never told its name.
  //
  // Only a visit where something actually happened is written. An opened tab is
  // not practice, and a log that counts it would be flattering rather than
  // useful.
  let openedAt = 0
  let itemsDone = 0
  /** Which frames, words or drills — so that the same one returned to on a
   *  different day is visible as repetition rather than as more volume. Capped,
   *  because a row is a summary and not a transcript of an evening. */
  let itemsSeen: string[] = []

  function openTool(key: Tool) {
    void recordVisit()
    tool = key
    openedAt = Date.now()
    itemsDone = 0
    itemsSeen = []
  }

  /** One more thing said out loud. Advancing is the only evidence available
   *  that the student did the thing rather than read it. */
  function didOne(ref?: string | null) {
    itemsDone += 1
    if (ref && itemsSeen.length < 40 && !itemsSeen.includes(ref)) itemsSeen = [...itemsSeen, ref]
  }

  /** Whether they reached the end of what this tool had to offer. Recorded and
   *  never scored: giving up on a drill says the drill was wrong for them. */
  function reachedEnd(): boolean {
    if (tool === 'frames') return frameIndex >= frames.length - 1
    if (tool === 'warmups') return drillIndex >= shownDrills.length - 1
    if (tool === 'clarity') return targetIndex >= targets.length - 1
    // Vocabulary has no end — the words come round again — so finishing is not
    // a thing that can happen and claiming it either way would be a guess.
    return true
  }

  async function recordVisit() {
    const was = tool
    const done = itemsDone
    const seen = itemsSeen
    const ended = reachedEnd()
    itemsDone = 0
    itemsSeen = []
    if (was === 'menu' || done === 0 || !session.profile) return

    const shelf = TOOLS.find((t) => t.key === was)
    try {
      await supabase.from('tool_practice').insert({
        student_id: session.profile.id,
        tool: was,
        // The drill's own skill where there is one, since a warm-up is aimed at
        // something specific and the other shelves cover several things at once.
        skill: was === 'warmups' ? shownDrills[drillIndex]?.skill ?? null : shelf?.skills[0] ?? null,
        aimed: curated.some((c) => c.key === was) && focus !== null,
        items: done,
        seconds: Math.min(3600, Math.round((Date.now() - openedAt) / 1000)),
        item_refs: seen.length > 0 ? seen : null,
        completed: ended,
      })
    } catch {
      // Losing a practice record is not worth a word to a student who has just
      // been practising. It counts distinct days downstream, and there will be
      // another one.
    }
  }

  // Leaving the tab, closing the app, or switching tools all end a visit.
  $effect(() => () => void recordVisit())

  async function load() {
    if (loaded) return
    // Content tables are readable by any signed-in user where status is
    // published, so these need no endpoint of their own.
    const [v, f, t, bank, d] = await Promise.all([
      supabase.from('vocab_sets').select('words').eq('status', 'published').limit(3),
      supabase.from('sentence_frames').select('id, frame').eq('status', 'published').order('level'),
      supabase.from('pronunciation_targets').select('id, feature, why_it_affects_clarity, practice').eq('status', 'published'),
      supabase.from('vocab_bank').select('word').eq('student_id', session.profile!.id),
      supabase.from('drills').select('id, title, say, instructions, skill').eq('status', 'published').order('level'),
    ])
    // `words` is jsonb, so the generated types call it Json. The shape is
    // enforced by the content validator before anything is published, which is
    // where that guarantee actually lives.
    words = ((v.data ?? []) as unknown as Array<{ words: Word[] }>).flatMap((s) => s.words ?? [])
    frames = (f.data ?? []) as Frame[]
    targets = (t.data ?? []) as Target[]
    savedWords = ((bank.data ?? []) as Array<{ word: string }>).map((r) => r.word)
    drills = (d.data ?? []) as Drill[]
    loaded = true
  }

  async function saveWord() {
    if (saving || !currentWord) return
    saving = true
    error = null
    try {
      const { error: err } = await supabase.from('vocab_bank').upsert(
        {
          student_id: session.profile!.id,
          word: currentWord.word,
          example_sentence: sentence.trim() || null,
          last_practiced_at: new Date().toISOString(),
          times_practiced: 1,
        },
        { onConflict: 'student_id,word' },
      )
      if (err) throw err
      if (!savedWords.includes(currentWord.word)) savedWords = [...savedWords, currentWord.word]
      sentence = ''
      wordIndex = (wordIndex + 1) % Math.max(words.length, 1)
      // A word saved is a sentence said out loud, which is the whole exercise.
      didOne(currentWord.word)
    } catch (err) {
      error = messageFor(err)
    } finally {
      saving = false
    }
  }

  load()
</script>

<section class="shell">
  {#if tool === 'menu'}
    <div class="card">
      <p class="eyebrow">Build your English</p>
      <h1 class="display">A few minutes on the words themselves</h1>
      <p class="sub">
        Speaking practice grows your nerve. This grows what you have to say with it.
      </p>

      <!-- A reason, without a label. "Picked for you" is a direction; naming
           the gap would be the evaluation raw, which is the thing that costs a
           student their nerve. -->
      {#if focus}
        <p class="aimed">These are the ones picked for what you are practising right now.</p>
      {/if}

      <div class="tools">
        {#each curated as t (t.key)}
          <button class="tool" onclick={() => openTool(t.key)}>
            <b>{t.title}</b>
            <span>{t.blurb}</span>
            {#if t.key === 'vocab' && savedWords.length > 0}<em>{savedWords.length} words saved</em>{/if}
            {#if t.key === 'warmups' && aimedDrills.length > 0}<em>{aimedDrills.length} aimed at this</em>{/if}
          </button>
        {/each}
      </div>

      <!-- Deliberately one extra tap, and deliberately not hidden. Nothing
           here is locked or earned — the default is direction, and the shelf
           is there for the student who wants it. -->
      {#if rest.length > 0}
        {#if showAll}
          <div class="tools">
            {#each rest as t (t.key)}
              <button class="tool" onclick={() => openTool(t.key)}>
                <b>{t.title}</b>
                <span>{t.blurb}</span>
              </button>
            {/each}
          </div>
        {:else}
          <button class="link-btn centred" onclick={() => (showAll = true)}>
            All tools ({rest.length} more)
          </button>
        {/if}
      {/if}

      {#if onClose}
        <button class="btn btn-secondary btn-block" onclick={onClose}>Back</button>
      {/if}
    </div>

  {:else if tool === 'vocab'}
    <div class="card">
      <p class="eyebrow">New words, out loud</p>
      {#if currentWord}
        <h1 class="display">{currentWord.word}</h1>
        <p class="hint">{currentWord.hint}</p>
        <p class="example">Like this: “{currentWord.example}”</p>
        <p class="sub">
          Now say your own sentence with it, out loud. Then write it here so you can find it
          again.
        </p>
        <textarea bind:value={sentence} rows="2" placeholder="Your sentence…"></textarea>
        <button class="btn btn-primary btn-block" onclick={saveWord} disabled={saving}>
          {saving ? 'Saving…' : 'Said it — save the word'}
        </button>
        <p class="counter">{wordIndex + 1} of {words.length}</p>
      {:else}
        <p class="sub">No words available yet.</p>
      {/if}
      {#if error}<div class="msg msg-error">{error}</div>{/if}
      <button class="link-btn centred" onclick={() => openTool('menu')}>Back</button>
    </div>

  {:else if tool === 'frames'}
    <div class="card">
      <p class="eyebrow">Sentence starters</p>
      {#if frames[frameIndex]}
        <h1 class="display frame">{frames[frameIndex].frame}</h1>
        <p class="sub">
          Say it out loud three times, filling the blanks differently each time. A ready-made
          opening means you are never starting from nothing.
        </p>
        <div class="row">
          <button class="btn btn-secondary" disabled={frameIndex === 0}
                  onclick={() => (frameIndex -= 1)}>Back</button>
          <button class="btn btn-primary grow"
                  onclick={() => { didOne(frames[frameIndex]?.id); frameIndex = Math.min(frameIndex + 1, frames.length - 1) }}
                  disabled={frameIndex >= frames.length - 1}>Next starter</button>
        </div>
        <p class="counter">{frameIndex + 1} of {frames.length}</p>
      {:else}
        <p class="sub">No sentence starters available yet.</p>
      {/if}
      <button class="link-btn centred" onclick={() => openTool('menu')}>Back</button>
    </div>

  {:else if tool === 'warmups'}
    <div class="card">
      <p class="eyebrow">Short warm-ups</p>
      {#if shownDrills[drillIndex]}
        <h1 class="display">{shownDrills[drillIndex].title}</h1>
        {#if shownDrills[drillIndex].say}
          <p class="say">“{shownDrills[drillIndex].say}”</p>
        {/if}
        <p class="why">{shownDrills[drillIndex].instructions}</p>
        <p class="note">Out loud is the whole point. Nobody is listening to this one.</p>
        <div class="row">
          <button class="btn btn-secondary" disabled={drillIndex === 0}
                  onclick={() => (drillIndex -= 1)}>Back</button>
          <button class="btn btn-primary grow"
                  onclick={() => { didOne(shownDrills[drillIndex]?.id); drillIndex = Math.min(drillIndex + 1, shownDrills.length - 1) }}
                  disabled={drillIndex >= shownDrills.length - 1}>Next</button>
        </div>
        <p class="counter">{drillIndex + 1} of {shownDrills.length}</p>
      {:else}
        <p class="sub">Nothing available yet.</p>
      {/if}
      <button class="link-btn centred" onclick={() => openTool('menu')}>Back</button>
    </div>

  {:else}
    <div class="card">
      <p class="eyebrow">Being understood</p>
      {#if targets[targetIndex]}
        <h1 class="display">{targets[targetIndex].feature}</h1>
        <p class="why">{targets[targetIndex].why_it_affects_clarity}</p>
        {#if targets[targetIndex].practice}
          <div class="practice">
            <span class="lbl">Try it</span>
            <p>{targets[targetIndex].practice}</p>
          </div>
        {/if}
        <p class="note">
          This is about being easy to follow — never about changing how you sound.
        </p>
        <div class="row">
          <button class="btn btn-secondary" disabled={targetIndex === 0}
                  onclick={() => (targetIndex -= 1)}>Back</button>
          <button class="btn btn-primary grow"
                  onclick={() => { didOne(targets[targetIndex]?.id); targetIndex = Math.min(targetIndex + 1, targets.length - 1) }}
                  disabled={targetIndex >= targets.length - 1}>Next</button>
        </div>
        <p class="counter">{targetIndex + 1} of {targets.length}</p>
      {:else}
        <p class="sub">Nothing available yet.</p>
      {/if}
      <button class="link-btn centred" onclick={() => openTool('menu')}>Back</button>
    </div>
  {/if}
</section>

<style>
  .shell { max-width: 480px; margin: 28px auto; padding: 0 24px; }

  .tools { display: flex; flex-direction: column; gap: 8px; margin: 4px 0 18px; }
  .tool {
    text-align: left; padding: 16px; border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--paper); min-height: var(--tap-min);
  }
  .tool:hover { border-color: var(--teal); background: var(--teal-soft); }
  .tool b { display: block; font-size: var(--text-body); color: var(--ink); margin-bottom: 3px; }
  .tool span { display: block; font-size: var(--text-ui); color: var(--ink-soft); }
  .tool em {
    display: block; margin-top: 6px; font-style: normal;
    font-family: var(--font-mono); font-size: var(--text-caption); color: var(--teal);
  }

  .aimed { font-size: var(--text-ui); color: var(--ink-soft); margin: 0 0 10px; }
  .say {
    font-size: var(--text-lead); color: var(--teal-ink); margin: 0 0 12px; line-height: 1.4;
  }

  .hint { font-size: var(--text-ui); color: var(--ink-soft); margin: 0 0 6px; }
  .example { font-size: var(--text-ui); color: var(--teal-ink); margin: 0 0 16px; }
  .frame { font-size: var(--text-title); }
  .why { font-size: var(--text-ui); color: var(--ink-soft); margin: 0 0 14px; }

  .practice {
    background: var(--teal-soft); border: 1px solid var(--teal-line);
    border-radius: var(--radius); padding: 14px 16px; margin-bottom: 14px;
  }
  .practice .lbl {
    font-family: var(--font-mono); font-size: var(--text-caption); letter-spacing: 0.07em;
    text-transform: uppercase; color: var(--teal-ink); opacity: 0.7;
  }
  .practice p { font-size: var(--text-ui); color: var(--teal-ink); margin: 4px 0 0; }
  .note { font-size: var(--text-caption); color: var(--ink-faint); margin: 0 0 16px; }

  textarea {
    width: 100%; padding: 12px; border: 1px solid var(--line); border-radius: var(--radius);
    font-family: inherit; font-size: var(--text-body); background: var(--paper);
    color: var(--ink); resize: vertical; margin-bottom: 12px;
  }

  .row { display: flex; gap: 8px; }
  .grow { flex: 1; }
  .counter {
    font-family: var(--font-mono); font-size: var(--text-caption); color: var(--ink-faint);
    text-align: center; margin: 12px 0 0;
  }
  .centred { display: block; margin: 12px auto 0; }
</style>
