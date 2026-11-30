<script lang="ts">
  import type { SessionPlan } from './lib/api'
  import Home from './routes/Home.svelte'
  import Speak from './routes/Speak.svelte'
  import Practise from './routes/Practise.svelte'
  import You from './routes/You.svelte'
  import Onboarding from './routes/Onboarding.svelte'
  import Teacher from './routes/Teacher.svelte'
  import Icon from './lib/Icon.svelte'
  import { geminiKey, setGeminiKey, serverHasKey, reset, load } from './lib/store'
  import { canTranscribe } from './lib/voice'

  // The student shell from the full product, without accounts.
  type Tab = 'today' | 'practise' | 'you'
  let tab = $state<Tab>('today')
  let inSession = $state(false)
  let startPlan = $state<SessionPlan | null>(null)
  let focus = $state<SessionPlan['focus']>(null)
  let practiseOpened = $state(false)
  let speakBusy = $state(false)
  // The self-check: before the first task, or again from Settings.
  let asking = $state<'before-task' | 'from-settings' | null>(null)
  // The classroom demo sits beside the student app, not inside it.
  let teaching = $state(false)
  const idle = $derived(!speakBusy && !inSession && !asking)
  const showTabs = $derived(idle && !teaching)

  function switchView() {
    settingsOpen = false
    teaching = !teaching
    window.scrollTo(0, 0)
  }

  function begin(plan: SessionPlan) {
    settingsOpen = false
    if (!load().asked) {
      asking = 'before-task'
      return
    }
    startPlan = plan
    inSession = true
  }

  function answered() {
    const then = asking
    asking = null
    if (then === 'before-task') {
      // No plan is handed over: it has to be made again from the new answers.
      startPlan = null
      inSession = true
    }
  }

  function changeAnswers() {
    settingsOpen = false
    tab = 'today'
    asking = 'from-settings'
  }
  $effect(() => { if (tab === 'practise') practiseOpened = true })

  let settingsOpen = $state(false)
  let savedKey = $state(geminiKey())
  let keyInput = $state('')
  let onServer = $state(false)
  serverHasKey().then((has) => (onServer = has))
  const keyStatus = $derived(
    savedKey ? 'set in this browser' : onServer ? 'set on the server' : 'key not set',
  )

  function saveKey() {
    setGeminiKey(keyInput.trim())
    savedKey = keyInput.trim()
    keyInput = ''
    settingsOpen = false
  }

  function removeKey() {
    setGeminiKey('')
    savedKey = ''
  }

  function startOver() {
    reset()
    location.reload()
  }
</script>

<header class="topbar">
  <span class="brand">Oration</span>
  <span class="actions">
    {#if idle}
      <button class="link-btn settings" onclick={switchView}>
        {teaching ? 'Student view' : 'Teacher view'}
      </button>
    {/if}
    {#if showTabs}
      <button class="link-btn settings" aria-expanded={settingsOpen}
              onclick={() => (settingsOpen = !settingsOpen)}>
        Settings
      </button>
    {/if}
  </span>
</header>

{#if settingsOpen && showTabs}
  <div class="panel card">
    <p class="eyebrow">Optional Gemini key</p>
    <p><strong>Gemini: {keyStatus}</strong></p>
    <p>
      Oration works without one, using {canTranscribe
        ? "your browser's speech recognition and the sound of your recording"
        : 'the sound of your recording (this browser has no speech recognition)'}.
      With a key, Gemini listens to the recording instead.
    </p>
    <p class="small">
      The key is kept only in this browser. With a key, your recording is sent to Google's Gemini API.
      Without one, Chrome's speech recognition also sends audio to Google to turn it into text.
    </p>
    {#if savedKey}
      <button class="btn btn-secondary btn-block" onclick={removeKey}>Remove my key</button>
    {:else}
      <input type="password" autocomplete="off" placeholder="Paste a Gemini API key"
             aria-label="Gemini API key" bind:value={keyInput} />
      <button class="btn btn-primary btn-block" onclick={saveKey} disabled={!keyInput.trim()}>
        Save in this browser
      </button>
    {/if}
    <button class="btn btn-secondary btn-block" onclick={changeAnswers}>
      Answer the starting questions again
    </button>
    <button class="link-btn" onclick={startOver}>Reset my practice data</button>
  </div>
{/if}

<main class:tabbed={showTabs}>
  {#if teaching}
    <Teacher />
  {/if}
  <div hidden={teaching || tab !== 'today'}>
    {#if asking}
      <Onboarding onDone={answered} onBack={() => (asking = null)} />
    {:else if inSession}
      <Speak
        initialPlan={startPlan}
        onBusyChange={(b) => (speakBusy = b)}
        onHome={() => { inSession = false; speakBusy = false }}
        onPractise={() => { inSession = false; speakBusy = false; tab = 'practise' }} />
    {:else}
      <Home
        onStart={begin}
        onPractise={() => (tab = 'practise')}
        onPlan={(p) => (focus = p.focus ?? null)} />
    {/if}
  </div>
  {#if practiseOpened}
    <div hidden={teaching || tab !== 'practise'}>
      <Practise {focus} />
    </div>
  {/if}
  <!-- Mounted fresh each visit, so the board is never stale. -->
  {#if tab === 'you' && !teaching}
    <You />
  {/if}
</main>

{#if showTabs}
  <nav class="tabs" aria-label="Sections">
    <button class:on={tab === 'today'} aria-current={tab === 'today' ? 'page' : undefined}
            onclick={() => (tab = 'today')}>
      <Icon name="today" size={20} />Today
    </button>
    <button class:on={tab === 'practise'} aria-current={tab === 'practise' ? 'page' : undefined}
            onclick={() => (tab = 'practise')}>
      <Icon name="practise" size={20} />Practise
    </button>
    <button class:on={tab === 'you'} aria-current={tab === 'you' ? 'page' : undefined}
            onclick={() => (tab = 'you')}>
      <Icon name="you" size={20} />Leaderboard
    </button>
  </nav>
{/if}

<style>
  .topbar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 22px; max-width: 480px; margin: 0 auto;
  }
  .brand {
    font-family: var(--font-display); font-weight: 800; font-size: 22px;
    letter-spacing: -0.02em; color: var(--brand);
  }
  .actions { display: flex; gap: 4px; }
  .settings { font-size: 14px; }
  .panel { width: calc(100% - 36px); max-width: 444px; margin: 0 auto 14px; display: grid; gap: 10px; }
  .panel p { margin: 0; }
  .panel .small { font-size: 13px; color: var(--ink-faint); }
  .panel input {
    width: 100%; padding: 13px 14px; color: var(--ink);
    background: var(--paper-sunk); border: 1.5px solid var(--line); border-radius: 14px;
  }
  main.tabbed { padding-bottom: 104px; }
  .tabs {
    position: fixed; left: 12px; right: 12px; bottom: calc(10px + env(safe-area-inset-bottom));
    z-index: 5; display: flex; gap: 4px; max-width: 444px; margin: 0 auto; padding: 6px;
    background: var(--paper-raised); border: 1px solid var(--line); border-radius: 999px;
    box-shadow: var(--shadow-md);
  }
  .tabs button {
    flex: 1; display: flex; align-items: center; justify-content: center; gap: 7px;
    min-height: 48px; border: 0; border-radius: 999px; background: none;
    font-size: 14px; font-weight: 700; color: var(--ink-faint);
  }
  .tabs button.on { background: var(--teal-soft); color: var(--teal-ink); }
</style>
