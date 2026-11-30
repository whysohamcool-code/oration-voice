# Oration: prototype

**Practise speaking by speaking.** A private, voice-first practice partner for
Indian students who are afraid of speaking in public. It works on the fear:
low-stakes practice, breathing, reframing a worry, repetition and one next step.

Theme: Inclusive education.

No sign-in, no server and no keys needed.

## Run it

```bash
npm install
npm run dev
```

Open the printed address in **Google Chrome** and allow the microphone.

## Try it in two minutes

1. Tap **Start today's task**.
2. Optional: **Hear the question**, or open **Need a moment first?** for
   breathing, a warm-up or a worry to reframe.
3. Tap the record button and answer aloud (speech recognition expects English). Say **"I am done"** (or tap stop).
4. Tap **Done**, write a reflection if you like, then **Finish**.
5. Read or hear what it noticed and the one thing to do now. Play your take back.
6. Open **Practise** for openers and warm-ups.
7. Open **Leaderboard**. It ranks effort only (20 points a session). With no
   sign-in, the other rows are clearly labelled sample classmates.

## With and without a key

| | No key (default) | Your own Gemini key (Settings) |
|---|---|---|
| Speech to text | Browser speech recognition | Gemini listens to the recording |
| Sound analysis | In the browser, from the waveform | Same |
| Choosing the focus | Rules in `src/lib/shared/evaluation.ts` | Same rules |
| If it fails | No words: feedback from the waveform only | Falls back to the browser |

The key is typed into the app and kept in that browser's local storage. It is
never in this repository.

## What is real and what is simplified

This is a small slice of the full Oration product, which has accounts, a Supabase
backend and a teacher's tool for live class turns.

- **Copied from the product:** the screens' logic, redesigned for this
  prototype, plus the waveform analyser, the metrics, the scheduling and focus
  rules, and the practice content for fear (stages, questions, openers,
  warm-ups and reframes).
- **Replaced for the prototype:** `src/lib/supabase.ts` and `src/lib/backend.ts`
  answer in the browser instead of Supabase Edge Functions.
- **Left out:** sign-in, the teacher side, anxiety questionnaires and progress
  charts.

## Privacy

Practice data stays in your browser (**Settings → Reset** clears it). The
recording is held in memory only. Chrome's speech recognition sends audio to
Google to turn it into text. With a Gemini key, the recording is also sent to
Google's Gemini API.

## Limits

- Browser speech recognition needs internet and works best in Chrome.
- Some phones can't record and transcribe at the same time. If no words are
  picked up, you get waveform feedback, or you can add a Gemini key.
- Browser transcripts often drop "um" and "uh", so filler counts can be low.
- Feedback from one short recording is marked with its confidence. It is
  coaching, not an assessment, and it never scores accent.
