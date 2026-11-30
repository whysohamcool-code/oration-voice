<script lang="ts">
  import { untrack } from 'svelte'
  import { api, messageFor, uploadTake, type SessionPlan, type TakeResult } from '../lib/api'
  import { analyse } from '../lib/acoustics'
  import { session } from '../lib/session.svelte'
  import Icon from '../lib/Icon.svelte'
  import LiveWave from '../lib/LiveWave.svelte'
  import { speak, hush, startTranscript, stopTranscript, clearTranscript, canTranscribe } from '../lib/voice'


  interface Props {
    /** The plan the home screen already fetched, so we don't ask twice. */
    initialPlan?: SessionPlan | null
    /** Lets the shell hide the tab bar mid-session so nobody loses a recording. */
    onBusyChange?: (busy: boolean) => void
    /** Fired when they leave a finished session, so the shell can ask for a willingness check. */
    onFinished?: () => void
    /** Back to the welcome screen. */
    onHome?: () => void
    /** Across to the word work. */
    onPractise?: () => void
  }
  let { initialPlan = null, onBusyChange, onFinished, onHome, onPractise }: Props = $props()

  /**
   * A seed, not a binding.
   *
   * This component is mounted once per session and thrown away at the end of
   * it, so the plan the home screen already fetched is read exactly once, on
   * the way in. `untrack` says so out loud — otherwise Svelte quite reasonably
   * warns that a prop read here will never update.
   */
  const seed = untrack(() => initialPlan)

  type Step = 'loading' | 'speak' | 'breathe' | 'warmup' | 'reframe' | 'reflect' | 'done'
  let step = $state<Step>(seed ? 'speak' : 'loading')
  let plan = $state<SessionPlan | null>(seed)
  let loadError = $state<string | null>(null)
  let error = $state<string | null>(null)

  // Offered, not imposed: collapsed by default so the microphone is the first
  // thing on the screen rather than the last.
  let helpersOpen = $state(false)
  let used = $state({ breathe: false, warmup: false, reframe: false })

  async function loadPlan() {
    step = 'loading'
    loadError = null
    try {
      plan = await api.nextSession()
      step = 'speak'
    } catch (err) {
      loadError = messageFor(err)
    }
  }

  // --- reframe ---------------------------------------------------------------
  let chosenCounter = $state<string | null>(null)

  // --- breathe ---------------------------------------------------------------
  // Four in, six out. The longer out-breath is the part that settles a racing
  // heart, so the timing is not decorative.
  const IN = 4, OUT = 6
  const BREATH_TOTAL = 60
  let breathSecond = $state(0)
  let breathTimer: ReturnType<typeof setInterval> | null = null
  const phase = $derived(breathSecond % (IN + OUT) < IN ? 'in' : 'out')
  const reduceMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  function startBreathing() {
    breathSecond = 0
    step = 'breathe'
    breathTimer = setInterval(() => {
      breathSecond += 1
      if (breathSecond >= BREATH_TOTAL) stopBreathing()
    }, 1000)
  }
  function stopBreathing() {
    if (breathTimer) clearInterval(breathTimer)
    breathTimer = null
  }
  function backToSpeaking(which: keyof typeof used) {
    stopBreathing()
    used[which] = true
    step = 'speak'
  }

  const speakSeconds = $derived(plan?.session.speakSeconds ?? 30)

  let recorder: MediaRecorder | null = null
  let chunks: Blob[] = []
  let recording = $state(false)
  let secondsLeft = $state(0)
  let recordedUrl = $state<string | null>(null)
  let recordedBlob: Blob | null = null
  let spokenSeconds = 0
  let startedAt = 0

  let take = $state<TakeResult | null>(null)
  let takeState = $state<'idle' | 'working' | 'done' | 'failed'>('idle')
  let recTimer: ReturnType<typeof setInterval> | null = null
  let micError = $state<string | null>(null)
  let liveText = $state('')
  let liveStream = $state.raw<MediaStream | null>(null)

  /**
   * "Busy" means there is something to lose — a running recording, a clip not
   * yet submitted, a session part-way through. The shell hides the tab bar
   * while this is true, so a stray tap on another tab cannot throw away a take
   * someone has just recorded.
   *
   * `done` is explicitly not busy even though a recording still exists on it.
   * The session is saved by then, and the screen it lands on is the one showing
   * the points just earned — trapping a student there until they agree to start
   * another session would be the same mistake in a new place.
   */
  const busy = $derived(
    step !== 'done' &&
      (recording || Boolean(recordedUrl) || (step !== 'speak' && step !== 'loading')),
  )
  $effect(() => onBusyChange?.(busy))

  let starting = false
  let gone = false

  async function startRecording() {
    if (starting || recording) return
    starting = true
    micError = null
    hush()
    liveText = ''
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // The permission prompt can outlast the screen that asked for it.
      if (gone || step !== 'speak') {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      chunks = []
      recorder = new MediaRecorder(stream)
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
      recorder.onstop = () => {
        recordedBlob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' })
        recordedUrl = URL.createObjectURL(recordedBlob)
        // Measured, not counted in timer ticks: rounding down inflates the pace.
        spokenSeconds = Math.max(Math.round((Date.now() - startedAt) / 1000), 1)
        stream.getTracks().forEach((t) => t.stop())
      }
      recorder.start()
      startedAt = Date.now()
      recording = true
      liveStream = stream
      startTranscript((text) => (liveText = text), stopRecording)
      secondsLeft = speakSeconds
      recTimer = setInterval(() => {
        secondsLeft -= 1
        if (secondsLeft <= 0) stopRecording()
      }, 1000)
    } catch {
      micError =
        'We could not reach your microphone. Check the permission in your browser, or carry on without recording.'
    } finally {
      starting = false
    }
  }

  function stopRecording() {
    if (recTimer) clearInterval(recTimer)
    recTimer = null
    stopTranscript()
    liveStream = null
    if (recorder?.state === 'recording') recorder.stop()
    recording = false
  }

  function redo() {
    clearTranscript()
    liveText = ''
    if (recordedUrl) URL.revokeObjectURL(recordedUrl)
    recordedUrl = null
    recordedBlob = null
    take = null
    takeState = 'idle'
    secondsLeft = 0
  }

  /**
   * Upload and process while they reflect, so nobody watches a spinner.
   *
   * Deliberately never throws into the UI: a failed upload must not cost the
   * student the session they just did.
   */
  async function processInBackground() {
    if (!recordedBlob || !session.profile || !plan) return
    takeState = 'working'
    try {
      const [audioPath, acoustics] = await Promise.all([
        uploadTake(session.profile.id, recordedBlob),
        analyse(recordedBlob),
      ])
      take = await api.processTake({
        audioPath,
        promptText: plan.prompt.text,
        durationSeconds: spokenSeconds,
        targetSeconds: speakSeconds,
        acoustics,
      })
      takeState = 'done'
    } catch (err) {
      console.error('take processing failed:', err)
      takeState = 'failed'
    }
  }

  // --- reflect ---------------------------------------------------------------
  let reflection = $state('')
  let saving = $state(false)
  let finished = $state<Awaited<ReturnType<typeof api.completeSession>> | null>(null)

  async function finish() {
    if (saving || !plan) return
    saving = true
    error = null
    try {
      // A skipped recording earns the points for showing up, but the question
      // is not marked as spoken.
      finished = await api.completeSession({ promptId: recordedUrl ? plan.prompt.id : undefined })
      await session.refreshProfile()
      step = 'done'
    } catch (err) {
      error = messageFor(err)
    } finally {
      saving = false
    }
  }

  /**
   * Reset everything and pull a fresh prompt for another go.
   *
   * Still here, because a student on a roll should not have to walk back
   * through the home screen to keep going. It is just no longer the only door
   * out of a finished session, or the loudest one.
   */
  async function again() {
    redo()
    chosenCounter = null
    reflection = ''
    finished = null
    helpersOpen = false
    used = { breathe: false, warmup: false, reframe: false }
    onFinished?.()
    await loadPlan()
  }

  /** The ordinary way out: back to the greeting, with today's work behind you. */
  function home() {
    onFinished?.()
    onHome?.()
  }

  /**
   * The way out for someone who is not ready after all.
   *
   * The tab bar is gone for the whole session now, so without this a student
   * who opened the prompt and froze would have nothing to tap but the
   * microphone. Backing out has to be free, and cost nothing they have earned.
   */
  function leave() {
    onHome?.()
  }

  $effect(() => () => {
    gone = true
    stopRecording()
    stopBreathing()
    stopTranscript()
    hush()
    if (recTimer) clearInterval(recTimer)
    if (recordedUrl) URL.revokeObjectURL(recordedUrl)
  })

  if (!seed) loadPlan()
</script>

<section class="shell">
  {#if step === 'loading'}
    <div class="card centre">
      {#if loadError}
        <div class="msg msg-error">{loadError}</div>
        <button class="btn btn-secondary" onclick={loadPlan}>Try again</button>
      {:else}
        <p class="waiting-text" role="status" aria-live="polite">Finding something to talk about…</p>
      {/if}
    </div>

  {:else if step === 'speak' && plan}
    {#if !recording && !recordedUrl}
      <button class="leave" onclick={leave}>← Not right now</button>
    {/if}
    <div class="card speak-card">
      <p class="eyebrow">{speakSeconds} seconds</p>
      <h1 class="display">{plan.prompt?.text}</h1>
      {#if plan.prompt && !recording}
        <button class="chip-btn" onclick={() => speak(plan?.prompt?.text ?? '')}>
          <Icon name="sound" size={20} /> Hear the question
        </button>
      {/if}

      {#if plan.promptPriorReps > 0}
        <p class="repeat-note">
          This one is back on purpose. Saying the same thing again is what makes it stop
          being frightening.
        </p>
      {/if}

      <div class="recorder">
        {#if !recordedUrl}
          <div class="ring">
            <LiveWave stream={liveStream} />
            <button class="rec" class:on={recording}
                    aria-label={recording ? 'Stop recording' : 'Start recording'}
                    onclick={recording ? stopRecording : startRecording}>
              <Icon name={recording ? 'stop' : 'mic'} size={52} />
            </button>
          </div>
          <p class="timer">{recording ? `${secondsLeft}s left` : 'Tap to start'}</p>
          {#if recording && canTranscribe}
            <p class="sub small">Say “I am done” to stop.</p>
          {/if}
          {#if liveText}<p class="live" aria-live="polite">{liveText}</p>{/if}
        {:else}
          <audio controls src={recordedUrl}></audio>
          <button class="btn btn-secondary" onclick={redo}>Record again</button>
        {/if}
        {#if micError}<div class="msg msg-error">{micError}</div>{/if}
      </div>

      {#if recordedUrl || micError}
        <button class="btn btn-primary btn-block"
                onclick={() => { step = 'reflect'; void processInBackground() }}>
          Done
        </button>
      {:else if !recording}
        <button class="link-btn skip"
                onclick={() => { step = 'reflect'; void processInBackground() }}>
          Skip recording today
        </button>
      {/if}

      {#if !recording && !recordedUrl}
        <div class="helpers">
          <button class="helpers-toggle" aria-expanded={helpersOpen}
                  onclick={() => (helpersOpen = !helpersOpen)}>
            Need a moment first? <span class="chev" class:open={helpersOpen}>▾</span>
          </button>
          {#if helpersOpen}
            <div class="helper-row">
              <button class="helper" class:spent={used.breathe} onclick={startBreathing}>
                <b>Breathe</b><span>1 min</span>
              </button>
              {#if plan.drill}
                <button class="helper" class:spent={used.warmup} onclick={() => (step = 'warmup')}>
                  <b>Warm up</b><span>20 sec</span>
                </button>
              {/if}
              {#if plan.reframe}
                <button class="helper" class:spent={used.reframe} onclick={() => (step = 'reframe')}>
                  <b>Nervous?</b><span>30 sec</span>
                </button>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>

  {:else if step === 'breathe'}
    <div class="card centre">
      <p class="eyebrow">Breathe</p>
      <div class="breath" class:inhale={phase === 'in'} class:still={reduceMotion}
           role="img" aria-label={phase === 'in' ? 'Breathe in' : 'Breathe out'}>
        <span>{phase === 'in' ? 'in' : 'out'}</span>
      </div>
      <p class="count">{Math.max(BREATH_TOTAL - breathSecond, 0)}s left</p>
      <p class="sub small">In through your nose for four. Out through your mouth for six.</p>
      <button class="btn btn-primary btn-block" onclick={() => backToSpeaking('breathe')}>
        {breathSecond >= BREATH_TOTAL ? 'Ready' : "I'm ready"}
      </button>
    </div>

  {:else if step === 'warmup'}
    <div class="card">
      <p class="eyebrow">Warm up · nothing here is recorded</p>
      {#if plan?.drill?.say}
        <h1 class="display">Say this out loud</h1>
        <blockquote class="say">{plan.drill.say}</blockquote>
        <div class="how">
          <span class="lbl">How to say it</span>
          <p>{plan.drill.instructions}</p>
        </div>
      {:else}
        <h1 class="display">{plan?.drill?.title ?? 'Say something, out loud'}</h1>
        <div class="how">
          <span class="lbl">Do this out loud</span>
          <p>{plan?.drill?.instructions ?? 'Say your name and one thing about your day.'}</p>
        </div>
      {/if}
      <button class="btn btn-primary btn-block" onclick={() => backToSpeaking('warmup')}>
        Done — I said it out loud
      </button>
    </div>

  {:else if step === 'reframe'}
    <div class="card">
      <p class="eyebrow">Before you speak</p>
      <h1 class="display">{plan?.reframe?.worry ?? 'What is worrying you right now?'}</h1>
      <p class="sub">Which feels most true? There is no right answer.</p>
      <div class="options">
        {#each plan?.reframe?.counters ?? [] as counter}
          <button class="option" class:picked={chosenCounter === counter}
                  onclick={() => (chosenCounter = counter)}>{counter}</button>
        {/each}
      </div>
      <button class="btn btn-primary btn-block" onclick={() => backToSpeaking('reframe')}>
        Back to speaking
      </button>
    </div>

  {:else if step === 'reflect'}
    <div class="card">
      <p class="eyebrow">Last thing · optional</p>
      <h1 class="display">What went better than you feared?</h1>
      <p class="sub">Just for this moment. It is not saved.</p>
      <textarea bind:value={reflection} rows="3" placeholder="Even something small."></textarea>
      <button class="btn btn-primary btn-block" onclick={finish} disabled={saving}>
        {saving ? 'Finishing…' : 'Finish'}
      </button>
      {#if error}<div class="msg msg-error">{error}</div>{/if}
    </div>

  {:else}
    <div class="card centre">
      <img class="mascot" src="ori-cheer.png" alt="" aria-hidden="true" />
      <h1 class="display big">{recordedUrl ? 'You spoke.' : 'You showed up.'}</h1>
      <p class="sub">{recordedUrl ? 'That was the whole job.' : 'That counts. Try saying it out loud next time.'}</p>
      <div class="earned">
        <span class="pill">+{finished?.xpGained ?? 20} points</span>
        <span class="pill">{finished?.streak ?? 1} day streak</span>
      </div>

      {#if takeState === 'working'}
        <p class="listening">Listening back to what you said…</p>
      {:else if takeState === 'done' && take}
        {#if take.feedback}
          <div class="feedback">
            {#each take.feedback.feed_back as line}
              <p>{line}</p>
            {/each}

            {#if take.reading}
              <p class="reading">
                This recording: <b>{take.reading.label}</b>{#if take.reading.confidence}
                  — {take.reading.confidence} confidence{/if}
              </p>
            {/if}
            {#if take.hint}
              <p class="hint">{take.hint}</p>
            {/if}

            <button class="chip-btn" onclick={() => speak([...(take?.feedback?.feed_back ?? []), take?.feedback?.feed_forward.step ?? ''].join(' '))}>
              <Icon name="sound" size={20} /> Hear this feedback
            </button>

            <div class="next">
              <span class="lbl">Right now</span>
              <p>{take.feedback.feed_forward.step}</p>
              {#if take.feedback.feed_forward.why}
                <p class="why">{take.feedback.feed_forward.why}</p>
              {/if}
              {#if recordedUrl}
                <audio controls src={recordedUrl}></audio>
              {/if}
            </div>
          </div>
        {/if}

        {#if take.shown?.length}
          <div class="numbers">
            {#each take.shown as n}
              <div class="num">
                <b>{n.value}</b><span>{n.label}</span>
                {#if n.note}<em>{n.note}</em>{/if}
              </div>
            {/each}
          </div>
        {/if}
        {#if take.transcript}
          <details class="heard">
            <summary>What we heard</summary>
            <p>{take.transcript}</p>
          </details>
        {/if}
        <p class="sub small">Listened with: {take.source}</p>
      {:else if takeState === 'failed'}
        <p class="listening">
          We could not listen back this time — but the practice still counted.
        </p>
        {#if recordedUrl}
          <audio controls src={recordedUrl}></audio>
        {/if}
      {/if}

      <button class="btn btn-primary btn-block" onclick={home}>Back home</button>

      <div class="suggest">
        <p>Pick up an opener or a warm-up for next time?</p>
        <button class="btn btn-secondary btn-block" onclick={() => { onFinished?.(); onPractise?.() }}>
          Openers &amp; warm-ups →
        </button>
      </div>

      <button class="link-btn again" onclick={again}>or speak again</button>
    </div>
  {/if}
</section>

<style>
  .shell { max-width: 480px; margin: 0 auto; padding: 0 18px 28px; }
  .centre { text-align: center; }
  .leave {
    background: none; border: 0; padding: 6px 4px; font-size: 14.5px; font-weight: 600;
    color: var(--ink-soft); min-height: var(--tap-min); margin-bottom: 4px;
  }
  .speak-card { text-align: center; padding-top: 28px; }
  .speak-card .display { font-size: 31px; margin-bottom: 14px; }
  .repeat-note {
    background: var(--sun-soft); border: 1px solid var(--sun-line); color: var(--sun-ink);
    border-radius: 14px; padding: 11px 14px; font-size: 14px; margin: 14px 0 0;
  }

  .recorder { display: flex; flex-direction: column; align-items: center; gap: 8px; margin: 10px 0 6px; }
  .ring { position: relative; width: 248px; height: 248px; display: grid; place-items: center; }
  .rec {
    position: relative; width: 128px; height: 128px; border-radius: 50%; border: 0;
    background: var(--brand); color: #fff; display: grid; place-items: center;
    box-shadow: var(--shadow-md);
  }
  .rec.on { background: var(--danger); }
  .timer { font-weight: 700; font-size: 16px; color: var(--ink-soft); margin: 0; }
  .live {
    width: 100%; max-height: 6.5em; overflow-y: auto; margin: 8px 0 0; padding: 12px 14px;
    background: var(--paper-sunk); border-radius: 14px; font-size: 15px; text-align: left;
  }
  .skip { display: block; margin: 2px auto 0; color: var(--ink-faint); }
  audio { width: 100%; max-width: 340px; }
  textarea {
    width: 100%; padding: 14px; margin-bottom: 14px; border-radius: 14px; resize: vertical;
    border: 1.5px solid var(--line); background: var(--paper-sunk); color: var(--ink);
  }

  .helpers { margin-top: 14px; padding-top: 8px; border-top: 1px solid var(--line); }
  .helpers-toggle {
    display: block; width: 100%; min-height: var(--tap-min); background: none; border: 0;
    font-size: 14.5px; font-weight: 600; color: var(--ink-soft);
  }
  .chev { display: inline-block; transition: transform 180ms var(--ease-out); }
  .chev.open { transform: rotate(180deg); }
  .helper-row { display: flex; gap: 8px; margin-top: 8px; }
  .helper {
    flex: 1; min-height: 62px; padding: 10px 6px; border-radius: 16px; border: 0;
    background: var(--teal-soft); color: var(--teal-ink);
  }
  .helper b { display: block; font-size: 15px; }
  .helper span { display: block; font-size: 12px; }
  .helper.spent { opacity: 0.5; }

  .breath {
    width: 180px; height: 180px; border-radius: 50%; margin: 28px auto 20px;
    background: var(--sun-soft); border: 6px solid var(--sun); color: var(--sun-ink);
    display: flex; align-items: center; justify-content: center;
    font-family: var(--font-display); font-weight: 700; font-size: 19px;
    transition: transform 6s ease-in-out;
  }
  .breath.inhale { transform: scale(1.12); transition: transform 4s ease-in-out; }
  .breath.still { transition: none; transform: scale(1); }
  .count { font-size: 14px; color: var(--ink-faint); margin: 0 0 10px; }
  .sub.small { font-size: 14px; margin-bottom: 12px; }

  .say {
    margin: 14px 0; padding: 18px; border-radius: 18px; background: var(--sun-soft);
    color: var(--sun-ink); font-family: var(--font-display); font-size: 23px; line-height: 1.3;
  }
  .how { margin: 0 0 16px; }
  .how .lbl { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.07em; color: var(--ink-faint); }
  .how p { margin: 4px 0 0; }
  .options { display: flex; flex-direction: column; gap: 10px; margin: 4px 0 18px; }
  .option {
    text-align: left; padding: 15px 16px; border: 2px solid var(--line); border-radius: 16px;
    background: var(--paper-raised); color: var(--ink); min-height: var(--tap-min);
  }
  .option.picked { border-color: var(--brand); background: var(--teal-soft); color: var(--teal-ink); font-weight: 600; }

  /* the result: a small celebration, then the one thing to do */
  .mascot { display: block; width: 128px; height: 128px; margin: 0 auto 12px; border-radius: 50%; background: var(--sun); transition: transform 520ms var(--ease-out), opacity 300ms ease; }
  @starting-style { .mascot { transform: scale(0.9); opacity: 0; } }
  .display.big { font-size: 42px; font-weight: 800; }
  .earned { display: flex; gap: 8px; justify-content: center; margin: 2px 0 20px; flex-wrap: wrap; }
  .pill {
    background: var(--sun-soft); color: var(--sun-ink); border: 1px solid var(--sun-line);
    border-radius: 999px; padding: 8px 16px; font-size: 14.5px; font-weight: 700;
  }
  .listening { font-size: 14.5px; color: var(--ink-faint); margin: 0 0 16px; }
  .feedback { text-align: left; margin: 0 0 18px; }
  .feedback > p { margin: 0 0 10px; }
  .reading { font-size: 14px; color: var(--ink-faint); }
  .reading b { color: var(--ink); }
  .hint { font-size: 15.5px; }
  .feedback > .chip-btn { margin: 4px 0 14px; }
  .next { background: var(--brand); color: #fff; border-radius: 22px; padding: 20px; box-shadow: var(--shadow-md); }
  .next .lbl { font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--sun); }
  .next p { font-family: var(--font-display); font-weight: 600; font-size: 20px; line-height: 1.3; margin: 8px 0 0; }
  .next p.why { font-family: var(--font-body); font-weight: 400; font-size: 14.5px; color: #dfe3ff; margin-top: 10px; }
  .next audio { margin-top: 14px; max-width: 100%; }

  .numbers { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0 0 16px; text-align: left; }
  .num { background: var(--paper-sunk); border-radius: 16px; padding: 13px 15px; }
  .num:last-child:nth-child(odd) { grid-column: 1 / -1; }
  .num b { display: block; font-family: var(--font-display); font-weight: 800; font-size: 26px; line-height: 1.1; }
  .num span { font-size: 13px; color: var(--ink-soft); font-weight: 600; }
  .num em { display: block; font-style: normal; font-size: 12px; color: var(--ink-faint); }
  .heard { font-size: 14.5px; text-align: left; margin-bottom: 6px; }
  .heard summary { cursor: pointer; font-weight: 600; min-height: var(--tap-min); display: flex; align-items: center; justify-content: center; }
  .suggest { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line); }
  .suggest p { font-size: 14.5px; color: var(--ink-soft); margin: 0 0 10px; }
  .again { display: block; margin: 10px auto 0; color: var(--ink-faint); }
</style>
