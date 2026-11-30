<script lang="ts">
  import { untrack } from 'svelte'
  import { api, messageFor, uploadTake, type SessionPlan, type TakeResult } from '../lib/api'
  import { analyse } from '../lib/acoustics'
  import { session } from '../lib/session.svelte'
  import { speak, hush, startTranscript, stopTranscript, clearTranscript, canTranscribe } from '../lib/voice'

  /**
   * The session runner. One job: the thing you are here to say.
   *
   * Everything about where a student stands — which stage, how many reps, what
   * they have earned — lives on the home screen. Once a session starts, none of
   * it is on screen: a prompt, a microphone, and the three calming steps folded
   * behind one line. The rung still sets what is asked and for how long, it is
   * simply not narrated here.
   *
   * The session ends by going *back* somewhere, never by starting another one.
   * A screen whose only exit is "speak again" makes finishing feel like failing
   * to leave.
   */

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

  // --- speak -----------------------------------------------------------------
  //
  // Three sources, in order of how specific they are to tonight. A task was
  // sized when it was set, and re-sizing it here would mean the brief they
  // read yesterday asks for something different now. Otherwise the server's
  // plan, which grows with their rung and how much they have been speaking
  // (PRD F3). The last term is only a floor for an old cached plan.
  const speakSeconds = $derived(
    plan?.task?.targetSeconds ?? plan?.session?.speakSeconds ?? 30,
  )

  let recorder: MediaRecorder | null = null
  let chunks: Blob[] = []
  let recording = $state(false)
  let secondsLeft = $state(0)
  let recordedUrl = $state<string | null>(null)
  let recordedBlob: Blob | null = null
  let spokenSeconds = 0

  let take = $state<TakeResult | null>(null)
  let takeState = $state<'idle' | 'working' | 'done' | 'failed'>('idle')
  let recTimer: ReturnType<typeof setInterval> | null = null
  let micError = $state<string | null>(null)
  let liveText = $state('')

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

  async function startRecording() {
    micError = null
    hush()
    liveText = ''
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      chunks = []
      recorder = new MediaRecorder(stream)
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
      recorder.onstop = () => {
        recordedBlob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' })
        recordedUrl = URL.createObjectURL(recordedBlob)
        spokenSeconds = Math.max(speakSeconds - secondsLeft, 1)
        stream.getTracks().forEach((t) => t.stop())
      }
      recorder.start()
      recording = true
      startTranscript((text) => (liveText = text), stopRecording)
      secondsLeft = speakSeconds
      recTimer = setInterval(() => {
        secondsLeft -= 1
        if (secondsLeft <= 0) stopRecording()
      }, 1000)
    } catch {
      micError =
        'We could not reach your microphone. Check the permission in your browser, or carry on without recording.'
    }
  }

  function stopRecording() {
    if (recTimer) clearInterval(recTimer)
    recTimer = null
    stopTranscript()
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
      // Measured here because the phone is already holding the waveform, and
      // in parallel with the upload because both are waiting on the same clip
      // and neither needs the other (PRD §21). `analyse` resolves to null on
      // anything it cannot understand rather than throwing — a device that
      // cannot decode its own recording must not cost the student their take.
      const [audioPath, acoustics] = await Promise.all([
        uploadTake(session.profile.id, recordedBlob),
        analyse(recordedBlob),
      ])
      take = await api.processTake({
        audioPath,
        promptId: plan.prompt?.id,
        promptText: plan.prompt?.text,
        rungTitle: plan.rung.title,
        durationSeconds: spokenSeconds,
        // What was asked for, alongside what happened. The model reading the
        // audio needs both to say anything useful about pauses or pace.
        targetSeconds: speakSeconds,
        assignmentId: plan.task?.id,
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
      finished = await api.completeSession({
        rungId: plan.rung.id,
        promptId: plan.prompt?.id,
        reframe: chosenCounter ? { worry: plan.reframe?.worry, counter: chosenCounter } : null,
        reflection: reflection.trim() || null,
      })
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
    <div class="card">
      <p class="eyebrow">{speakSeconds} seconds</p>
      <h1 class="display">{plan.prompt?.text}</h1>
      {#if plan.prompt && !recording}
        <button class="link-btn" onclick={() => speak(plan?.prompt?.text ?? '')}>Hear the question</button>
      {/if}

      {#if plan.promptPriorReps > 0}
        <p class="repeat-note">
          This one is back on purpose. Saying the same thing again is what makes it stop
          being frightening.
        </p>
      {/if}

      <div class="recorder">
        {#if !recordedUrl}
          <button class="rec" class:on={recording}
                  aria-label={recording ? 'Stop recording' : 'Start recording'}
                  onclick={recording ? stopRecording : startRecording}>
            <span class="glyph">{recording ? '■' : '●'}</span>
          </button>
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
        <!-- Small on purpose. As a full-width primary button this was the
             loudest thing on the screen, inviting a student to skip the one
             step the whole session exists for. -->
        <button class="link-btn skip"
                onclick={() => { step = 'reflect'; void processInBackground() }}>
          Skip recording today
        </button>
      {/if}

      <!-- One line, closed. The three steps behind it are real interventions,
           but as a permanent row under the microphone they read as three more
           chores between a student and speaking. -->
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
      <!--
        Why this warm-up and not another one. Only shown when the server
        actually aimed it at the last thing they were asked to work on, so the
        app never claims a connection it did not make. It is the sentence that
        turns advice into something the practice is built around.

        No mention of who asked (product owner's rule, 2026-09-03) — the student
        app never names a teacher. "What you are working on" is both teacher-free
        and the more accurate description: by this point it is theirs.
      -->
      {#if plan?.nextStep?.aimed}
        <p class="because">This one is for what you are working on right now.</p>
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
      <p class="sub">Only you ever read this.</p>
      <textarea bind:value={reflection} rows="3" placeholder="Even something small."></textarea>
      <button class="btn btn-primary btn-block" onclick={finish} disabled={saving}>
        {saving ? 'Saving…' : 'Finish'}
      </button>
      {#if error}<div class="msg msg-error">{error}</div>{/if}
    </div>

  {:else}
    <div class="card centre">
      <img class="mascot" src="ori-cheer.png" alt="" aria-hidden="true" />
      <h1 class="display big">You spoke.</h1>
      <p class="sub">That was the whole job.</p>
      <div class="earned">
        <span class="pill">+{finished?.xpGained ?? 20} points</span>
        <span class="pill">{finished?.streak ?? 1} day streak</span>
      </div>

      {#if takeState === 'working'}
        <p class="listening">Listening back to what you said…</p>
      {:else if takeState === 'done' && take}
        <!--
          Words first, numbers last, and that order is the point (PRD F4).

          The sentence is what a student takes away from this screen; the
          numbers are what they glance at. Leading with three figures made the
          screen read as a scorecard for something they had just been brave
          enough to do, and the figures were the least useful thing on it.
        -->
        {#if take.feedback}
          <div class="feedback">
            {#each take.feedback.feed_back as line}
              <p>{line}</p>
            {/each}

            <!--
              The reading of this recording, and then the measured fact that
              explains it.

              The gap's name used to be withheld here, on the grounds that a
              category with your name on it is what costs somebody their nerve.
              That is true of a badge and not of a reading, and the distinction
              is the whole of the principle this screen now follows: every
              measurement of what they did, and no label for what they are.
              "This recording: Keeping the thread — fair confidence" describes
              the take. "Your gap is FLOW" would be the badge, and still is not
              allowed. `confidence` is a statement about how much evidence stood
              behind the call, not about the speaker.
            -->
            {#if take.reading}
              <p class="reading">
                This recording: <b>{take.reading.label}</b>{#if take.reading.confidence}
                  — {take.reading.confidence} confidence{/if}
              </p>
            {/if}
            {#if take.hint}
              <p class="hint">{take.hint}</p>
            {/if}

            <!--
              "Right now", not "next time", and the player under it is what
              makes that true.

              Every one of these lines starts from playing the recording back,
              because this is the one moment the audio still exists and the
              experience is still in their ear — their next recording is days
              away by design. A step they cannot act on until then was spending
              that moment on a promise.
            -->
            <button class="link-btn" onclick={() => speak([...(take?.feedback?.feed_back ?? []), take?.feedback?.feed_forward.step ?? ''].join(' '))}>
              Hear this feedback
            </button>

            <div class="next">
              <span class="lbl">Right now</span>
              <p>{take.feedback.feed_forward.step}</p>
              {#if take.feedback.feed_forward.why}
                <p class="why">{take.feedback.feed_forward.why}</p>
              {/if}
              <!--
                The blob is still in memory: `recordedUrl` is revoked only by
                `redo()` and by teardown, so submitting does not revoke it.
                This touches no retention rule — §3 rule 0e governs the server,
                where the clip was uploaded, read and deleted. What is left is
                the file on their own phone, which never left it.
              -->
              {#if recordedUrl}
                <audio controls src={recordedUrl}></audio>
              {/if}
            </div>
          </div>
        {/if}

        {#if take.shown?.length}
          <div class="numbers">
            {#each take.shown as n}
              <!--
                The reference sits with the number it explains. A figure a
                student cannot read against anything is the half of "a number
                next to a friendly reference point" that does the harm.
              -->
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
        <!-- They can still hear their own take, which is better than nothing
             at all on the one screen where nothing else worked. -->
        {#if recordedUrl}
          <audio controls src={recordedUrl}></audio>
        {/if}
      {/if}

      <!--
        Three exits, in the order they should be taken.

        Home is primary because the session is over and the point of finishing
        is to have finished. The word work sits under it as the thing worth
        doing next — it grows what a student has to say, which is the other half
        of being able to say it. "Speak again" stays available but quiet: it was
        the only button here, and a finished student was handed straight back to
        the start line with nothing to show for it.
      -->
      <button class="btn btn-primary btn-block" onclick={home}>Back home</button>

      <div class="suggest">
        <p>A few minutes on words and phrases, while it is fresh?</p>
        <button class="btn btn-secondary btn-block" onclick={() => { onFinished?.(); onPractise?.() }}>
          Words &amp; phrases →
        </button>
      </div>

      <button class="link-btn again" onclick={again}>or speak again</button>
    </div>
  {/if}
</section>

<style>
  .live, .heard { font-size: 14px; color: var(--ink-soft); text-align: left; }
  .live { max-height: 6.5em; overflow-y: auto; }
  .shell { max-width: 480px; margin: 8px auto 0; padding: 0 20px; }
  .centre { text-align: center; }

  .leave {
    background: none; border: 0; padding: 6px 2px 10px;
    font-family: inherit; font-size: 13px; color: var(--ink-faint);
    min-height: var(--tap-min);
  }
  .leave:hover { color: var(--ink-soft); }
  .sub.small { font-size: 13.5px; }
  .waiting-text { color: var(--ink-faint); font-size: 14px; margin: 20px 0; }

  /* ---------- speak ---------- */
  .recorder { display: flex; flex-direction: column; align-items: center; gap: 12px; margin: 26px 0; }
  .rec {
    width: 104px; height: 104px; border-radius: 50%; border: none;
    background: var(--brand); color: #06201d; font-size: 30px;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 0 8px var(--accent-glow);
  }
  .rec .glyph { line-height: 1; }
  .rec.on {
    background: var(--danger); color: #2a0d0d;
    box-shadow: 0 0 0 8px rgba(255, 123, 123, 0.18);
  }
  .timer { font-family: var(--font-mono); font-size: 14px; color: var(--ink-soft); margin: 0; }
  .skip { display: block; margin: 2px auto 0; color: var(--ink-faint); font-weight: 500; }
  audio { width: 100%; max-width: 320px; }

  .repeat-note {
    background: var(--teal-soft); border: 1px solid var(--teal-line); border-radius: 10px;
    padding: 12px 14px; font-size: 13.5px; color: var(--teal-ink); margin: 0 0 6px;
  }

  /* ---------- helpers ---------- */
  .helpers { margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--line); }
  .helpers-toggle {
    display: block; width: 100%; background: none; border: 0; padding: 6px;
    font-size: 13px; color: var(--ink-faint); font-family: inherit;
  }
  .chev { display: inline-block; transition: transform 0.15s ease; }
  .chev.open { transform: rotate(180deg); }
  .helper-row { display: flex; gap: 8px; margin-top: 10px; }
  .helper {
    flex: 1; padding: 11px 6px; border-radius: 10px; text-align: center;
    border: 1px solid var(--line); background: var(--paper-sunk); color: var(--ink);
    min-height: var(--tap-min);
  }
  .helper:hover { border-color: var(--brand-deep); }
  .helper b { display: block; font-size: 14px; font-weight: 600; }
  .helper span {
    display: block; font-family: var(--font-mono); font-size: 10.5px; color: var(--ink-faint);
  }
  .helper.spent { opacity: 0.45; }

  /* ---------- breathe ---------- */
  .breath {
    width: 160px; height: 160px; border-radius: 50%; margin: 20px auto 12px;
    background: var(--teal-soft); border: 2px solid var(--brand);
    display: flex; align-items: center; justify-content: center;
    font-family: var(--font-mono); font-size: 15px; color: var(--teal-ink);
    transform: scale(0.75);
    /* Four seconds to expand, six to contract — the animation IS the pacing. */
    transition: transform 6s ease-in-out;
  }
  .breath.inhale { transform: scale(1.1); transition: transform 4s ease-in-out; }
  .breath.still { transition: none; transform: scale(1); }
  .count { font-family: var(--font-mono); font-size: 13px; color: var(--ink-faint); margin: 0 0 12px; }

  /* ---------- warm up ---------- */
  .say {
    margin: 4px 0 16px; padding: 18px 20px;
    border-left: 3px solid var(--brand); border-radius: 0 10px 10px 0;
    background: var(--teal-soft);
    font-family: var(--font-display); font-size: 22px; line-height: 1.35;
    color: var(--teal-ink); text-wrap: balance;
  }
  .how {
    background: var(--paper-sunk); border: 1px solid var(--line);
    border-radius: 10px; padding: 14px 16px; margin-bottom: 16px;
  }
  .how .lbl {
    font-family: var(--font-mono); font-size: 10.5px; letter-spacing: 0.07em;
    text-transform: uppercase; color: var(--ink-faint);
  }
  .how p { font-size: 15px; color: var(--ink); margin: 4px 0 0; }
  .because {
    font-size: 12.5px; color: var(--ink-faint); margin: 12px 0 0;
    padding-top: 10px; border-top: 1px solid var(--line);
  }

  /* ---------- reframe ---------- */
  .options { display: flex; flex-direction: column; gap: 8px; margin: 4px 0 18px; }
  .option {
    text-align: left; padding: 14px 16px; border: 1px solid var(--line);
    border-radius: 10px; background: var(--paper-sunk); font-size: 15px;
    color: var(--ink); min-height: var(--tap-min);
  }
  .option.picked { border-color: var(--brand); background: var(--teal-soft); color: var(--teal-ink); }

  /* ---------- reflect ---------- */
  textarea {
    width: 100%; padding: 12px; border: 1px solid var(--line); border-radius: 10px;
    font-family: inherit; font-size: 16px; background: var(--paper-sunk);
    color: var(--ink); resize: vertical; margin-bottom: 14px;
  }
  textarea::placeholder { color: var(--ink-faint); }

  /* ---------- done ---------- */
  .mascot { display: block; width: 104px; height: 104px; margin: 0 auto 14px; border-radius: 50%; }
  .display.big { font-size: 34px; }
  .earned { display: flex; gap: 8px; justify-content: center; margin: 4px 0 16px; flex-wrap: wrap; }
  .pill {
    background: var(--teal-soft); color: var(--teal-ink); border: 1px solid var(--teal-line);
    border-radius: 999px; padding: 8px 16px; font-size: 14px; font-weight: 600;
  }

  .listening { font-size: 13.5px; color: var(--ink-faint); margin: 0 0 16px; }
  /* Under the words now, and quieter for it. */
  .numbers { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin: 4px 0 14px; opacity: 0.9; }
  /* Quieter than the two sentences above it and plainer than the step below:
     it is a reading, so it should not arrive as a headline. */
  .reading { font-size: 13.5px; color: var(--ink-faint); margin: 0 0 4px; }
  .reading b { color: var(--ink); font-weight: 500; }
  .hint { font-size: 15px; color: var(--ink); margin: 0 0 12px; }
  .num {
    background: var(--paper-sunk); border: 1px solid var(--line); border-radius: 10px;
    padding: 10px 14px; min-width: 84px;
  }
  .num b { display: block; font-family: var(--font-mono); font-size: 18px; color: var(--brand); }
  .num span {
    font-size: 10.5px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.04em;
  }
  /* Quieter than the label and not shouted in caps: it is there to be read
     once, by someone wondering whether their number is a problem. */
  .num em {
    display: block; margin-top: 3px; font-style: normal;
    font-size: 10px; line-height: 1.3; color: var(--ink-faint); opacity: 0.8;
  }

  .feedback { text-align: left; margin: 0 0 18px; }
  .feedback > p { font-size: 15px; color: var(--ink); margin: 0 0 10px; }
  .next {
    background: var(--teal-soft); border: 1px solid var(--teal-line);
    border-radius: 10px; padding: 14px 16px;
  }
  /* Sits under the line that tells them to play it back, so it wants a little
     air above it and none of the centring the pre-submit player has. */
  .next audio { margin-top: 10px; max-width: 100%; }
  .next .lbl {
    font-family: var(--font-mono); font-size: 10.5px; letter-spacing: 0.07em;
    text-transform: uppercase; color: var(--teal-ink); opacity: 0.75;
  }
  .next p { font-size: 15px; color: var(--teal-ink); margin: 4px 0 0; }
  .next .why { font-size: 13.5px; opacity: 0.85; margin-top: 6px; }

  .suggest { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line); }
  .suggest p { font-size: 14px; color: var(--ink-soft); margin: 0 0 10px; }
  .again { display: block; margin: 16px auto 0; color: var(--ink-faint); font-weight: 500; }
</style>
