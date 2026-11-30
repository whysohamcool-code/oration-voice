<script lang="ts">
  import type { SessionPlan } from './lib/api'
  import Home from './routes/Home.svelte'
  import Speak from './routes/Speak.svelte'
  import EnglishTools from './routes/EnglishTools.svelte'
  import { geminiKey, setGeminiKey, reset } from './lib/store'
  import { canTranscribe } from './lib/voice'

  // The student shell from the full product, without accounts or the You tab.
  type Tab = 'today' | 'practise'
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
  <span class="brand"><span class="dot"></span>Oration</span>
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
</main>

{#if showTabs}
  <nav class="tabs" aria-label="Sections">
    <button class:on={tab === 'today'} aria-current={tab === 'today' ? 'page' : undefined}
            onclick={() => (tab = 'today')}>
      <span class="glyph" aria-hidden="true">●</span>Today
    </button>
    <button class:on={tab === 'practise'} aria-current={tab === 'practise' ? 'page' : undefined}
            onclick={() => (tab = 'practise')}>
      <span class="glyph" aria-hidden="true">✦</span>Practise
    </button>
  </nav>
{/if}

<style>
  .topbar {
    display: flex; align-items: center; gap: 12px;
    padding: 14px 20px; max-width: 560px; margin: 0 auto;
  }
  .brand {
    font-family: var(--font-display); font-weight: 600; font-size: 18px;
    display: flex; align-items: center; gap: 8px;
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--brand); }

  /* Room for the bar, so the last control on a page is never under it. */
  main.tabbed { padding-bottom: 92px; }

  .tabs {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 5;
    display: flex; max-width: 560px; margin: 0 auto;
    background: var(--paper-raised); border-top: 1px solid var(--line);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .tabs button {
    flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px;
    background: none; border: 0; padding: 10px 4px 12px;
    font-family: inherit; font-size: 11.5px; color: var(--ink-faint);
    min-height: var(--tap-min);
  }
  .tabs .glyph { font-size: 15px; line-height: 1; }
  .tabs button.on { color: var(--brand); }

  .topbar { justify-content: space-between; }
  .settings { font-size: 12.5px; color: var(--ink-faint); font-weight: 400; }
  .panel { max-width: 520px; margin: 0 auto 12px; display: grid; gap: 10px; }
  .panel p { margin: 0; }
  .panel .small { font-size: 12.5px; color: var(--ink-faint); }
  .panel input {
    width: 100%; padding: 11px; font: inherit; color: var(--ink);
    background: var(--paper-sunk); border: 1px solid var(--line); border-radius: 10px;
  }
</style>
