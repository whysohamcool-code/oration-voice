<script lang="ts">
  import type { SessionPlan } from './lib/api'
  import Home from './routes/Home.svelte'
  import Speak from './routes/Speak.svelte'
  import EnglishTools from './routes/EnglishTools.svelte'
  import You from './routes/You.svelte'
  import Icon from './lib/Icon.svelte'
  import { geminiKey, setGeminiKey, reset } from './lib/store'
  import { canTranscribe } from './lib/voice'

  // The student shell from the full product, without accounts.
  type Tab = 'today' | 'practise' | 'you'
  let tab = $state<Tab>('today')
  let inSession = $state(false)
  let startPlan = $state<SessionPlan | null>(null)
  let focus = $state<SessionPlan['focus']>(null)
  let practiseOpened = $state(false)
  let speakBusy = $state(false)
  const showTabs = $derived(!speakBusy && !inSession)
  $effect(() => { if (tab === 'practise') practiseOpened = true })

  let settingsOpen = $state(false)
  let savedKey = $state(geminiKey())
  let keyInput = $state('')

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
  {#if showTabs}
    <button class="link-btn settings" aria-expanded={settingsOpen}
            onclick={() => (settingsOpen = !settingsOpen)}>
      {savedKey ? 'Gemini on' : 'Settings'}
    </button>
  {/if}
</header>

{#if settingsOpen && showTabs}
  <div class="panel card">
    <p class="eyebrow">Optional Gemini key</p>
    <p>
      Oration works without one, using {canTranscribe
        ? "your browser's speech recognition and the sound of your recording"
        : 'the sound of your recording (this browser has no speech recognition)'}.
      With a key, Gemini listens to the recording instead.
    </p>
    <p class="small">
      The key is kept only in this browser. With a key, your recording is sent to Google’s Gemini API.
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
    <button class="link-btn" onclick={startOver}>Reset my practice data</button>
  </div>
{/if}

<main class:tabbed={showTabs}>
  <div hidden={tab !== 'today'}>
    {#if inSession}
      <Speak
        initialPlan={startPlan}
        onBusyChange={(b) => (speakBusy = b)}
        onHome={() => { inSession = false; speakBusy = false }}
        onPractise={() => { inSession = false; speakBusy = false; tab = 'practise' }} />
    {:else}
      <Home
        onStart={(plan) => { startPlan = plan; inSession = true; settingsOpen = false }}
        onPractise={() => (tab = 'practise')}
        onPlan={(p) => (focus = p.focus ?? null)} />
    {/if}
  </div>
  {#if practiseOpened}
    <div hidden={tab !== 'practise'}>
      <EnglishTools {focus} />
    </div>
  {/if}
  <!-- Mounted fresh each visit, so the board is never stale. -->
  {#if tab === 'you'}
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
    padding: 10px 20px; max-width: 480px; margin: 0 auto;
  }
  .brand {
    font-size: var(--text-body); font-weight: 850; font-stretch: var(--wide);
    letter-spacing: 0.04em; text-transform: uppercase;
  }
  .settings { font-size: var(--text-ui); color: var(--ink-soft); }
  .panel { width: calc(100% - 40px); max-width: 440px; margin: 0 auto 14px; display: grid; gap: 10px; border-bottom: 1px solid var(--line); }
  .panel p { margin: 0; }
  .panel .small { font-size: var(--text-ui); color: var(--ink-faint); }
  .panel input {
    width: 100%; padding: 14px; color: var(--ink); background: var(--paper-raised);
    border: 1px solid var(--line); border-radius: var(--radius);
  }
  main.tabbed { padding-bottom: 96px; }
  .tabs {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; display: flex;
    max-width: 480px; margin: 0 auto; padding: 0 20px env(safe-area-inset-bottom);
    background: var(--paper); border-top: 1px solid var(--line);
  }
  .tabs button {
    flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
    min-height: 66px; border: 0; background: none; font-size: var(--text-caption); font-weight: 600;
    color: var(--ink-faint); box-shadow: inset 0 2px 0 transparent;
  }
  .tabs button.on { color: var(--ink); box-shadow: inset 0 2px 0 var(--ink); }
</style>
