/** The browser's own speech tools: reading aloud, and live speech-to-text. */

const Recognition: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition

export const canTranscribe = Boolean(Recognition)

export function speak(text: string): void {
  if (!window.speechSynthesis) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-IN'
  u.rate = 0.95
  speechSynthesis.speak(u)
}

export function hush(): void {
  window.speechSynthesis?.cancel()
}

const DONE = /\b(i am done|i'm done|i m done)\W*$/i

let rec: any = null
let live = false
let kept = ''
let current = ''
let failed = false

/**
 * True when the browser's speech-to-text could not run at all, as opposed to
 * hearing nothing. Some browsers record fine but cannot turn speech into text.
 */
export function transcriptFailed(): boolean {
  return !Recognition || failed
}

const full = () => `${kept} ${current}`.trim()

/**
 * Transcribe while the recorder runs. A browser cannot transcribe a finished
 * recording, so this has to listen alongside it. Saying "I am done" calls onDone.
 */
export function startTranscript(onText: (text: string) => void, onDone: () => void): void {
  stopTranscript()
  kept = ''
  current = ''
  failed = false
  if (!Recognition) return
  live = true
  const start = () => {
    const mine = new Recognition()
    rec = mine
    mine.lang = 'en-IN'
    mine.continuous = true
    mine.interimResults = true
    mine.onresult = (e: any) => {
      if (rec !== mine) return
      current = Array.from(e.results as ArrayLike<any>, (r) => r[0].transcript.trim()).join(' ')
      onText(full())
      if (live && DONE.test(full())) onDone()
    }
    mine.onerror = (e: any) => {
      if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported']
        .includes(e.error)) {
        live = false
        failed = true
      }
    }
    // Browsers end a session after a pause: keep the words and start again.
    mine.onend = () => {
      if (rec !== mine) return
      kept = full()
      current = ''
      if (live) setTimeout(() => { if (live && rec === mine) start() }, 150)
    }
    try { mine.start() } catch { failed = true /* waveform only */ }
  }
  start()
}

export function stopTranscript(): void {
  live = false
  try { rec?.stop() } catch { /* already stopped */ }
}

export function clearTranscript(): void {
  stopTranscript()
  rec = null
  kept = ''
  current = ''
}

export function stripDone(text: string): string {
  return text.replace(DONE, '').trim()
}

export function transcript(): string {
  return stripDone(full())
}
