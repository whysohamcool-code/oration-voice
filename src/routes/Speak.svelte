<script lang="ts">
  import { untrack } from 'svelte'
  import { api, messageFor, uploadTake, type SessionPlan, type TakeResult } from '../lib/api'
  import { analyse } from '../lib/acoustics'
  import { session } from '../lib/session.svelte'
  import Icon from '../lib/Icon.svelte'
  import LiveWave from '../lib/LiveWave.svelte'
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
              <Icon name={recording ? 'stop' : 'mic'} size={38} />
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
            <button class="chip-btn" onclick={() => speak([...(take?.feedback?.feed_back ?? []), take?.feedback?.feed_forward.step ?? ''].join(' '))}>
              <Icon name="sound" size={20} /> Hear this feedback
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
  .shell { max-width: 480px; margin: 0 auto; padding: 0 20px 28px; }
  .centre { text-align: left; }
  .leave {
    background: none; border: 0; padding: 6px 0; font-size: var(--text-ui); font-weight: 600;
    color: var(--ink-soft); min-height: var(--tap-min); margin-bottom: 6px;
  }
  .speak-card .display { font-size: var(--text-display); margin-bottom: 18px; }
  .repeat-note {
    border-left: 2px solid var(--ink); color: var(--ink-soft);
    padding: 2px 0 2px 12px; font-size: var(--text-ui); margin: 16px 0 0;
  }

  .recorder { display: flex; flex-direction: column; align-items: center; gap: 10px; margin: 32px 0 6px; }
  .ring { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 30px; }
  .rec {
    width: 92px; height: 92px; border-radius: 50%; display: grid; place-items: center;
    background: var(--live); color: var(--ink); border: 0;
    outline: 1px solid var(--line); outline-offset: 7px;
  }
  .rec:focus-visible { outline: 2px solid var(--ink); }
  .rec.on { outline-color: var(--live); }
  .timer { margin: 8px 0 0; font-size: var(--text-ui); font-weight: 600; color: var(--ink-soft); }
  .live {
    width: 100%; max-height: 7.5em; overflow-y: auto; margin: 12px 0 0; padding: 16px 0 0;
    border-top: 1px solid var(--line); font-size: var(--text-lead); text-align: left;
  }
  .skip { display: block; margin: 6px auto 0; color: var(--ink-faint); }
  audio { width: 100%; }
  textarea {
    width: 100%; padding: 14px; margin-bottom: 14px; border-radius: var(--radius); resize: vertical;
    border: 1px solid var(--line); background: var(--paper-raised); color: var(--ink);
  }

  .helpers { margin-top: 22px; border-top: 1px solid var(--line); }
  .helpers-toggle {
    display: flex; justify-content: space-between; width: 100%; min-height: 52px; align-items: center;
    background: none; border: 0; padding: 0; font-size: var(--text-ui); font-weight: 600; color: var(--ink-soft);
  }
  .chev { display: inline-block; transition: transform 180ms var(--ease-out); }
  .chev.open { transform: rotate(180deg); }
  .helper-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(90px, 1fr)); border: 1px solid var(--line); }
  .helper { min-height: 64px; padding: 10px 6px; border: 0; background: none; color: var(--ink); }
  .helper + .helper { border-left: 1px solid var(--line); }
  .helper b { display: block; font-size: var(--text-ui); }
  .helper span { display: block; font-size: var(--text-caption); color: var(--ink-faint); }
  .helper.spent { opacity: 0.45; }

  .breath {
    width: 200px; height: 200px; border-radius: 50%; margin: 36px auto 28px;
    border: 1px solid var(--ink); display: flex; align-items: center; justify-content: center;
    font-size: var(--text-lead); font-weight: 600; transition: transform 6s ease-in-out;
  }
  .breath.inhale { transform: scale(1.15); transition: transform 4s ease-in-out; }
  .breath.still { transition: none; transform: scale(1); }
  .count { font-size: var(--text-ui); color: var(--ink-faint); margin: 0 0 10px; }
  .sub.small { font-size: var(--text-ui); margin-bottom: 8px; }

  .say {
    margin: 18px 0; padding: 20px 0; border-block: 1px solid var(--line);
    font-size: var(--text-title); font-weight: 600; line-height: 1.3;
  }
  .how { margin: 0 0 18px; }
  .how .lbl { font-size: var(--text-caption); font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; color: var(--ink-faint); }
  .how p { margin: 6px 0 0; }
  .because { font-size: var(--text-ui); color: var(--ink-faint); }
  .options { display: flex; flex-direction: column; margin: 4px 0 20px; border-bottom: 1px solid var(--line); }
  .option {
    text-align: left; padding: 16px 12px; border: 0; border-top: 1px solid var(--line);
    background: none; color: var(--ink); min-height: var(--tap-min);
  }
  .option.picked { background: var(--ink); color: var(--paper); font-weight: 600; }

  /* the result: a poster, the one thing to do, then the readings as a table */
  .mascot { display: block; width: 112px; height: 112px; margin: 0 0 6px -10px; }
  .display.big { font-size: var(--text-poster); text-transform: uppercase; line-height: 0.95; }
  .earned { display: flex; gap: 22px; margin: 0 0 22px; padding: 12px 0; border-block: 1px solid var(--line); }
  .pill { font-size: var(--text-ui); font-weight: 700; }
  .listening { font-size: var(--text-ui); color: var(--ink-faint); margin: 0 0 16px; }
  .feedback { margin: 0 0 22px; }
  .feedback > p { margin: 0 0 10px; }
  .reading { font-size: var(--text-ui); color: var(--ink-faint); }
  .reading b { color: var(--ink); }
  .hint { color: var(--ink-soft); }
  .feedback > .chip-btn { margin: 4px 0 18px; }
  .next { background: var(--ink); color: var(--paper); border-radius: var(--radius); padding: 22px 20px; }
  .next .lbl { font-size: var(--text-caption); font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; }
  .next p { font-size: var(--text-title); font-weight: 700; line-height: 1.22; letter-spacing: -0.015em; margin: 10px 0 0; }
  .next p.why { font-size: var(--text-ui); font-weight: 450; letter-spacing: 0; line-height: 1.5; margin-top: 12px; }
  .next audio { margin-top: 16px; color-scheme: light; }

  .numbers { margin: 0 0 12px; border-bottom: 1px solid var(--line); }
  .num {
    display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: 16px;
    padding: 12px 0; border-top: 1px solid var(--line);
  }
  .num b { grid-column: 2; grid-row: 1 / span 2; font-size: var(--text-heading); font-weight: 300; font-stretch: var(--wide); }
  .num span { grid-column: 1; grid-row: 1; font-size: var(--text-ui); font-weight: 600; }
  .num em { grid-column: 1; font-style: normal; font-size: var(--text-caption); color: var(--ink-faint); }
  .heard { font-size: var(--text-ui); margin-bottom: 8px; }
  .heard summary { cursor: pointer; font-weight: 600; min-height: var(--tap-min); display: list-item; align-content: center; }
  .suggest { margin-top: 20px; padding-top: 18px; border-top: 1px solid var(--line); }
  .suggest p { font-size: var(--text-ui); color: var(--ink-soft); margin: 0 0 10px; }
  .again { display: block; margin: 12px auto 0; color: var(--ink-faint); }
</style>
