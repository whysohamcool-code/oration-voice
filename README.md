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
its main screen. **Settings** shows **Gemini: key not set**, and everything
works without one.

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
8. Tap **Teacher view** at the top for the classroom demo: pick groups or the
   whole class and an activity, start the class, mark a few turns, then finish
   to see the one next step each student would receive.

## The teacher view (a demo)

A simple version of the teacher's side, with no sign-in. The teacher view sends
nothing anywhere. It has two tabs.

**Home practice** shows where the student stands on the five-stage speaking
ladder, what is needed to move up, and how seconds spoken, pace, fillers,
silence and the longest pause have changed from the first recording to the
latest. A student is only compared with their own earlier recordings, no change
is coloured good or bad, and the charts do not measure fear. It also lists what
the app measured from practice done in the same browser: sessions, effort points, streak and stage, the focus the rules picked
and its confidence, and for each recording the seconds, words, pace, filler
words, silence, pauses, volume evenness and pitch movement (whichever could be
measured). It shows no self-check answers or reflections, and no recording or
transcript is kept. The numbers describe a recording and are not grades.

**Live class** uses a made-up class of eight, which is not connected to that
practice.

- **Plan.** Small groups or whole class, and a class activity. Students carry a
  readiness label (sample data), listed alphabetically. No score or ranking.
- **Score a live turn.** Composure, clarity and shape, each marked by what the
  teacher saw. Nothing scores accent.
- **After class.** Each student who spoke gets one next step, with no score,
  level or comparison, using the rules in `src/lib/shared/rubric.ts`.

## With and without a key

| | No key (default) | With a Gemini key (`.env` with Docker, or Settings) |
|---|---|---|
| Speech to text | Browser speech recognition | Gemini listens to the recording |
| Sound analysis | In the browser, from the waveform | Same |
| Choosing the focus | Rules in `src/lib/shared/evaluation.ts` | Same rules |
| If it fails | No words: feedback from the waveform only | Falls back to the browser |

With Docker, `GEMINI_API_KEY` stays on the server. A key typed into Settings is
kept in that browser only. No key is ever in this repository.

## Our research and method

**The aim:** get a student past the fear of speaking in public. The fear is not a
lack of information, so the method is built around speaking, again and again, at
a size the student can manage.

### Why the fear lasts, and what reduces it

In Clark and Wells’s (1995) cognitive model of social phobia, attention turned
on oneself, safety behaviours and going over the event afterwards keep the fear
going. Applying that model to everyday speaking fear is our extension.

A meta-analysis of 30 randomised controlled trials (1,355 participants) found
that psychological interventions reduced fear of public speaking compared with
control groups (g = 0.74, 95% CI 0.61–0.87). No theoretical approach clearly did
better than the others, technology-assisted delivery did as well as
face-to-face, and the authors found some signs of publication bias (Ebrahimi et
al. 2019). Those trials tested other interventions, not this app.

### One practice session

| Step | What the student does | Why | Source |
|---|---|---|---|
| Choose a starting point | Answers three self-check questions | Start where the first attempt is manageable | Our own rules (below) |
| Settle | Optional slow breathing, a warm-up, or a worry to look at differently | Skills and cognitive approaches are among the treatments studied. Bodily arousal is one of the things that shapes self-belief | Allen et al. 1989; Beck 1976; Bandura 1977 |
| Speak | Answers a short question aloud, in private | Graded exposure: meet the feared act in small steps | Wolpe 1958; Allen et al. 1989 |
| Reflect | Answers “What went better than you feared?” | In exposure work, what matters is finding that the feared result did not happen, more than feeling calm during the attempt | Craske et al. 2014 |
| Hear one next step | Reads or hears what was measured and what to do now | Useful feedback says what to do next. Feedback that turns attention to the self can make performance worse | Hattie & Timperley 2007; Kluger & DeNisi 1996 |
| Come back | Meets earlier questions again after 1, 3, 7, 14 and 30 days | Spaced study beats massed study. This was shown for verbal recall, so using it for speaking is our extrapolation. The exact gaps are our choice | Cepeda et al. 2006 |
| Move up | Longer speaking comes only after enough repeats | Succeeding at the task yourself is the most dependable source of self-belief, so a step reached too early works against it | Bandura 1977 |

### How feedback is decided

1. **Measure.** Words, pace and filler words from the transcript; pauses,
   silence, volume and pitch from the waveform, in the browser.
2. **Decide with written rules.** `src/lib/shared/evaluation.ts` picks one thing
   to work on and says how confident it is. A model never picks it.
3. **Say it as a next step.** The “right now” and “this time” lines are written
   in advance, and each focus takes turns among three wordings
   (`src/lib/wording.ts`). With Gemini, it also transcribes and adds one short
   observation.
4. **Choose what comes next.** That focus decides which warm-ups come first.

### What we deliberately never do

- **No grade and no labels.** A reading describes one recording, not the person
  (Kluger & DeNisi 1996).
- **No accent score.** A strong accent does not necessarily make speech hard to
  understand (Munro & Derwing 1995).
- **No ranking of talent.** Points reward finished sessions only.
- **No diagnosis.** Someone who says they avoid speaking is pointed gently to
  help, and can keep practising (performance-only social anxiety, DSM-5, is
  beyond what practice drills should claim to treat).

### How the starting questions are used

| Question | What it changes |
|---|---|
| How speaking in front of others feels | With the next answer, the level of the first topics |
| Who you could speak in front of today | Familiar topics, stories and explanations, or opinions |
| Biggest worry | The thought to reframe, and which warm-ups come first |

The rules are in `src/lib/intake.ts`. They are our own questions, not a
validated anxiety scale, and they give no score or label. Someone who answers
that they avoid speaking is also shown a gentle pointer to a helpline.

### How far to trust this

- **Oration has not been tested for effect.** The research supports the design.
  It does not show that this app works.
- The project's research notes record these as checked against the paper:
  Allen et al. 1989, Cepeda et al. 2006, and the figures cited from Kluger &
  DeNisi and Hattie & Timperley. The other sources are widely cited works that
  the notes do not mark as checked in that way.
- At home there is no audience, so private practice is only the first step. The
  fear of being judged has to be tested in front of people, which is what the
  class phase of the full product is for.
- The figures above from Ebrahimi et al. were checked against the publisher’s
  page.
- In Allen et al., combined approaches did well and skills training alone had the
  smallest effect. That is why this is not only a delivery drill. Their result
  for all three combined rests on just two small studies.
- The pace, pause, pitch and volume thresholds, the “most follow best near 140”
  reference, the practice gaps and the starting-question rules are our reasoned
  choices. They are not fitted to data.

### How we will test it

Fear measured at the start and end of a term; whether students who avoided
speaking now speak in class; and whether their latest recording is easier to
understand than their first. Logins and streaks do not count. One candidate
measure is the 17-item Public Speaking Class Anxiety Scale (Yaikhong & Usaha
2012). The research notes record its publisher page as licensing it CC BY 4.0,
which we will confirm before use.

### References

- Allen, M., Hunter, J. E., & Donohue, W. A. (1989). Meta-analysis of self-report data on the effectiveness of public speaking anxiety treatment techniques. *Communication Education, 38*(1), 54–76.
- Bandura, A. (1977). Self-efficacy: Toward a unifying theory of behavioral change. *Psychological Review, 84*(2), 191–215.
- Beck, A. T. (1976). *Cognitive Therapy and the Emotional Disorders.*
- Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. *Psychological Bulletin, 132*(3), 354–380.
- Clark, D. M., & Wells, A. (1995). A cognitive model of social phobia. In R. G. Heimberg, M. R. Liebowitz, D. A. Hope, & F. R. Schneier (Eds.), *Social phobia: Diagnosis, assessment, and treatment* (pp. 69–93). Guilford Press.
- Craske, M. G., Treanor, M., Conway, C. C., Zbozinek, T., & Vervliet, B. (2014). Maximizing exposure therapy: An inhibitory learning approach. *Behaviour Research and Therapy, 58*, 10–23.
- Ebrahimi, O. V., Pallesen, S., Kenter, R. M. F., & Nordgreen, T. (2019). Psychological interventions for the fear of public speaking: A meta-analysis. *Frontiers in Psychology, 10*, 488. https://doi.org/10.3389/fpsyg.2019.00488
- Hattie, J., & Timperley, H. (2007). The power of feedback. *Review of Educational Research, 77*(1), 81–112.
- Kluger, A. N., & DeNisi, A. (1996). The effects of feedback interventions on performance. *Psychological Bulletin, 119*(2), 254–284.
- Munro, M. J., & Derwing, T. M. (1995). Foreign accent, comprehensibility, and intelligibility in the speech of second language learners. *Language Learning, 45*(1), 73–97.
- Wolpe, J. (1958). *Psychotherapy by Reciprocal Inhibition.*
- Yaikhong, K., & Usaha, S. (2012). A measure of EFL public speaking class anxiety. *English Language Teaching, 5*(12), 23–35.

## What is real and what is simplified

This is a small slice of the full Oration product, which has accounts, a Supabase
backend and a fuller teacher's tool for live class turns.

- **Copied from the product:** the screens' logic, redesigned for this
  prototype, plus the waveform analyser, the metrics, the scheduling and focus
  rules, and the practice content for fear (stages, questions, openers,
  warm-ups and reframes). The teacher demo reuses the live-class rubric and the
  class activities; its screen is a new, smaller one.
- **Replaced for the prototype:** `src/lib/supabase.ts` and `src/lib/backend.ts`
  answer in the browser instead of Supabase Edge Functions.
- **Left out:** sign-in, real classes and saved class records, the link from
  class feedback to home practice, and anxiety questionnaires.

## Privacy

Practice data stays in your browser (**Settings → Reset** clears it). The
**Teacher view** shows its measurements to anyone using the same browser. The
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
