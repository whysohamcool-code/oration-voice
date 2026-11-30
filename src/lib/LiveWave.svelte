<script lang="ts">
  /** A ring that moves with the speaker's voice, so they can see they are heard. */
  let { stream }: { stream: MediaStream | null } = $props()
  let canvas: HTMLCanvasElement

  const SIZE = 248
  const BARS = 52

  $effect(() => {
    const g = canvas.getContext('2d')
    if (!g) return
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = canvas.height = SIZE * scale
    g.setTransform(scale, 0, 0, scale, 0, 0)
    const styles = getComputedStyle(canvas)
    const quiet = styles.getPropertyValue('--brand-dim')
    const loud = styles.getPropertyValue('--sun')

    const draw = (level: (i: number) => number) => {
      g.clearRect(0, 0, SIZE, SIZE)
      g.lineWidth = 5
      g.lineCap = 'round'
      for (let i = 0; i < BARS; i++) {
        const angle = (i / BARS) * Math.PI * 2 - Math.PI / 2
        const v = level(i)
        const length = 4 + v * 40
        const x = Math.cos(angle)
        const y = Math.sin(angle)
        g.strokeStyle = v > 0.12 ? loud : quiet
        g.beginPath()
        g.moveTo(SIZE / 2 + x * 76, SIZE / 2 + y * 76)
        g.lineTo(SIZE / 2 + x * (76 + length), SIZE / 2 + y * (76 + length))
        g.stroke()
      }
    }

    draw(() => 0)
    if (!stream || matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let audio: AudioContext
    try { audio = new AudioContext() } catch { return }
    void audio.resume()
    const analyser = audio.createAnalyser()
    analyser.fftSize = 256
    analyser.smoothingTimeConstant = 0.75
    audio.createMediaStreamSource(stream).connect(analyser)
    const data = new Uint8Array(analyser.frequencyBinCount)

    let frame = 0
    const tick = () => {
      analyser.getByteFrequencyData(data)
      // A voice lives in the low bins, so spread those all the way round the ring.
      draw((i) => data[1 + ((i * 7) % 20)] / 255)
      frame = requestAnimationFrame(tick)
    }
    tick()

    return () => {
      cancelAnimationFrame(frame)
      void audio.close()
    }
  })
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
  canvas {
    position: absolute; inset: 0; width: 248px; height: 248px; pointer-events: none;
  }
</style>
