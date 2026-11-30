<script lang="ts">
  /** A studio waveform: the last few seconds of the speaker's voice, scrolling. */
  let { stream }: { stream: MediaStream | null } = $props()
  let canvas: HTMLCanvasElement

  const HEIGHT = 112
  const STEP = 6

  $effect(() => {
    const g = canvas.getContext('2d')
    if (!g) return
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    const width = canvas.clientWidth || 320
    canvas.width = width * scale
    canvas.height = HEIGHT * scale
    g.setTransform(scale, 0, 0, scale, 0, 0)
    const styles = getComputedStyle(canvas)
    const quiet = styles.getPropertyValue('--line')
    const voice = styles.getPropertyValue('--ink')

    const bars = Math.floor(width / STEP)
    const levels = new Array<number>(bars).fill(0)
    const draw = () => {
      g.clearRect(0, 0, width, HEIGHT)
      levels.forEach((v, i) => {
        const h = Math.max(2, v * HEIGHT)
        g.fillStyle = v > 0.04 ? voice : quiet
        g.fillRect(i * STEP, (HEIGHT - h) / 2, 3, h)
      })
    }

    draw()
    if (!stream || matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let audio: AudioContext
    try { audio = new AudioContext() } catch { return }
    void audio.resume()
    const analyser = audio.createAnalyser()
    analyser.fftSize = 1024
    audio.createMediaStreamSource(stream).connect(analyser)
    const data = new Uint8Array(analyser.fftSize)

    let frame = 0
    let last = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (now - last < 55) return
      last = now
      analyser.getByteTimeDomainData(data)
      // Loudness of this slice (root mean square around the silent midpoint).
      let sum = 0
      for (const v of data) sum += ((v - 128) / 128) ** 2
      levels.push(Math.min(1, Math.sqrt(sum / data.length) * 3.2))
      levels.shift()
      draw()
    }
    frame = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(frame)
      void audio.close()
    }
  })
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
  canvas { display: block; width: 100%; height: 112px; }
</style>
