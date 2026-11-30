# Oration: prototype

**Practise speaking by speaking.** A private, voice-first practice partner for
Indian students who are afraid of speaking in public. It works on the fear:
low-stakes practice, breathing, reframing a worry, repetition and one next step.

Theme: Inclusive education.

No sign-in, no server and no keys needed.

## For judges: run it in one command

You need Docker (Docker Desktop on Windows or Mac) and Google Chrome. No keys,
no sign-in, no `.env` file.

```bash
git clone https://github.com/whysohamcool-code/oration-voice.git
cd oration-voice
docker compose up
```

The first run downloads the base images and builds the app. When the log goes
quiet, open <http://localhost:8080> in **Chrome**, allow the microphone, tap
**Start today's task** and answer aloud. Say **"I am done"** to finish.

[![Docker](https://github.com/whysohamcool-code/oration-voice/actions/workflows/docker.yml/badge.svg)](https://github.com/whysohamcool-code/oration-voice/actions/workflows/docker.yml)
This check runs `docker compose up` on a fresh copy with no keys.

## Run it with Docker

```bash
docker compose up --build
```

Open <http://localhost:8080> in **Google Chrome** and allow the microphone. Stop
it with `Ctrl+C`, then `docker compose down`.

No `.env` file or key is needed: `docker compose up` starts the app and shows
its main screen, with **Gemini: key not set** at the top.

### Environment variables

Listed with placeholders in [.env.example](.env.example). Both are optional.

| Variable | What it does | Default |
|---|---|---|
| `GEMINI_API_KEY` | Lets Gemini listen to recordings. Held by the server in the container and never sent to the browser | not set |
| `PORT` | Port on your computer | `8080` |

To set them, copy `.env.example` to `.env`, edit it, and run
`docker compose up` again. The app is only reachable from your own computer.

Use the `localhost` address. Browsers block the microphone on plain `http` at
any other address, such as your computer's network IP.

## Run it without Docker

```bash
npm install
npm run dev
```

Open the printed address in **Google Chrome** and allow the microphone.

## Try it in two minutes

1. Tap **Start today's task**. The first time, answer three short questions about
   how speaking feels (or skip them). They choose your first topics, warm-ups and
   the worry to reframe.
2. Optional: **Hear the question**, or open **Need a moment first?** for
   breathing, a warm-up or a worry to reframe.
3. Tap the record button and answer aloud (speech recognition expects English). Say **"I am done"** (or tap stop).
4. Tap **Done**, write a reflection if you like, then **Finish**.
5. Read or hear what it noticed and the one thing to do now. Play your take back.
6. Open **Practise** for openers and warm-ups.
7. Open **Leaderboard**. It ranks effort only (20 points a session). With no
   sign-in, the other rows are clearly labelled sample classmates.

## With and without a key

| | No key (default) | With a Gemini key (`.env` with Docker, or Settings) |
|---|---|---|
| Speech to text | Browser speech recognition | Gemini listens to the recording |
| Sound analysis | In the browser, from the waveform | Same |
| Choosing the focus | Rules in `src/lib/shared/evaluation.ts` | Same rules |
| If it fails | No words: feedback from the waveform only | Falls back to the browser |

With Docker, `GEMINI_API_KEY` stays on the server. A key typed into Settings is
kept in that browser only. No key is ever in this repository.

## How the starting questions are used

| Question | What it changes |
|---|---|
| How speaking in front of others feels | With the next answer, the level of the first topics |
| Who you could speak in front of today | Familiar topics, stories and explanations, or opinions |
| Biggest worry | The thought to reframe, and which warm-ups come first |

The rules are in `src/lib/intake.ts`. They are our own questions, not a
validated anxiety scale, and they give no score or label. Someone who answers
that they avoid speaking is also shown a gentle pointer to a helpline.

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
