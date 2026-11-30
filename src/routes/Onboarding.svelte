<script lang="ts">
  import Icon from '../lib/Icon.svelte'
  import { QUESTIONS, LEVEL_TOPICS, WORRIES, startingLevel, type Answers } from '../lib/intake'
  import { load, save } from '../lib/store'
  import { speak, hush } from '../lib/voice'

  let { onDone, onBack }: { onDone: () => void; onBack: () => void } = $props()

  let index = $state(0)
  let picked = $state<Partial<Answers>>({})
  const question = $derived(QUESTIONS[index])
  const complete = $derived(index >= QUESTIONS.length)
  const answers = $derived(complete ? (picked as Answers) : null)

  function choose(value: number | string) {
    hush()
    picked = { ...picked, [question.key]: value }
    index += 1
    if (index >= QUESTIONS.length) remember(picked as Answers)
  }

  function remember(result: Answers | null) {
    const state = load()
    save({ ...state, asked: true, intake: result ?? state.intake })
  }

  function back() {
    hush()
    if (index === 0) onBack()
    else index -= 1
  }

  function skip() {
    hush()
    remember(null)
    onDone()
  }

  $effect(() => () => hush())
</script>

<section class="shell">
  <button class="leave" onclick={back}>← Back</button>

  {#if !complete}
    {#key index}
      <div class="card">
        <p class="eyebrow">Question {index + 1} of {QUESTIONS.length}</p>
        <div class="steps" aria-hidden="true">
          {#each QUESTIONS as _, i}<span class:on={i <= index}></span>{/each}
        </div>
        <h1 class="display">{question.text}</h1>
        <button class="chip-btn" onclick={() => speak(question.text)}>
          <Icon name="sound" size={20} /> Hear the question
        </button>
        <div class="options">
          {#each question.options as option}
            <button class="option" class:picked={picked[question.key] === option.value}
                    onclick={() => choose(option.value)}>{option.label}</button>
          {/each}
        </div>
        <p class="fine">There is no right answer. This only decides where you start.</p>
      </div>
    {/key}
    <button class="link-btn skip" onclick={skip}>Skip these questions</button>
  {:else if answers}
    <div class="card">
      <p class="eyebrow">Thank you</p>
      <h1 class="display">Here is where we will start</h1>
      <ul>
        <li>Your first questions are about {LEVEL_TOPICS[startingLevel(answers)]}.</li>
        <li>Your warm-ups work on {WORRIES[answers.worry].helps}.</li>
        <li>Before you speak, you can look at your worry in a different way.</li>
      </ul>
      {#if answers.feel === 3}
        <p class="support">
          Many people avoid speaking, and it can get easier with practice and support. If the fear
          is keeping you from class or daily life, a counsellor can help. In India you can call
          Tele-MANAS on <a href="tel:14416">14416</a>. You can keep practising here too.
        </p>
      {/if}
      <button class="btn btn-primary btn-block" onclick={onDone}>Continue</button>
    </div>
  {/if}
</section>

<style>
  .shell { max-width: 480px; margin: 0 auto; padding: 0 18px 28px; }
  .leave {
    background: none; border: 0; padding: 6px 4px; margin-bottom: 4px; min-height: var(--tap-min);
    font-size: 14.5px; font-weight: 600; color: var(--ink-soft);
  }
  .steps { display: flex; gap: 6px; margin-bottom: 18px; }
  .steps span { flex: 1; height: 6px; border-radius: 999px; background: var(--paper-sunk); }
  .steps span.on { background: var(--brand); }
  .options { display: grid; gap: 10px; margin-top: 20px; }
  .option {
    text-align: left; min-height: 56px; padding: 15px 18px; border-radius: 16px;
    border: 2px solid var(--line); background: var(--paper-raised); color: var(--ink); font-weight: 600;
  }
  .option.picked { border-color: var(--brand); background: var(--teal-soft); color: var(--teal-ink); }
  @media (hover: hover) and (pointer: fine) { .option:hover { border-color: var(--brand); } }
  .fine { font-size: 14px; color: var(--ink-faint); margin: 14px 0 0; }
  .skip { display: block; margin: 8px auto 0; color: var(--ink-faint); }
  ul { margin: 6px 0 20px; padding-left: 20px; }
  li { margin-bottom: 10px; }
  .support {
    background: var(--teal-soft); color: var(--teal-ink); border-radius: 16px;
    padding: 14px 16px; font-size: 15px; margin: 0 0 18px;
  }
  .support a { color: inherit; font-weight: 700; }
</style>
