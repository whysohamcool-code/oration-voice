/**
 * Optional listening with Gemini. With a key typed into Settings the browser
 * calls Google directly. With an empty key it calls this app's own server,
 * which holds the key. The model listens and describes; the rules decide.
 */
const MODELS = ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-flash-latest']

export interface Heard {
  transcript: string
  observations: string[]
  strengths: string[]
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function geminiListen(blob: Blob, key: string, task: string): Promise<Heard> {
  const instructions =
    `A student was practising speaking aloud. The task was: "${task}". Listen to the recording. ` +
    'Return JSON only: {"transcript": string (word for word, keep um and uh; empty if there is no speech), ' +
    '"strengths": [one short sentence to the student about something they did], ' +
    '"observations": [one short sentence to the student about what could be heard]}. ' +
    'Plain English. Describe behaviour only. Never comment on accent or nativeness, ' +
    'never guess feelings, never give a score or grade.'
  const body = JSON.stringify({
    contents: [{ parts: [
      { inlineData: { mimeType: blob.type.split(';')[0] || 'audio/webm', data: await base64(blob) } },
      { text: instructions },
    ] }],
    generationConfig: { responseMimeType: 'application/json' },
  })

  let last = 'no model answered'
  for (const model of MODELS) {
    const res = await fetch(
      key
        ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
        : `api/gemini/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { 'x-goog-api-key': key } : { 'x-oration': '1' }),
        },
        body,
        signal: AbortSignal.timeout(30_000),
      },
    )
    if (res.status === 404 || res.status === 503) { last = `${model}: ${res.status}`; continue }
    if (!res.ok) throw new Error(`Gemini ${res.status}`)
    const data = await res.json()
    const parsed = JSON.parse(data.candidates?.[0]?.content?.parts?.[0]?.text ?? '')
    const lines = (v: unknown) =>
      Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').slice(0, 1) : []
    return {
      transcript: typeof parsed.transcript === 'string' ? parsed.transcript.trim() : '',
      strengths: lines(parsed.strengths),
      observations: lines(parsed.observations),
    }
  }
  throw new Error(`Gemini unavailable (${last})`)
}
