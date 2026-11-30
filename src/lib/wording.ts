/**
 * Different ways of saying the same advice.
 *
 * The rules in ./shared/evaluation.ts choose what to work on. If the evidence
 * is the same, so is the choice, and the same two sentences every time stop
 * being read. So each focus takes turns among three wordings. Nothing here
 * changes which focus is chosen. Every "now" line starts from playing the take
 * back, and every line is written in advance.
 */
import { briefFor, listenNowFor, type Gap } from './shared/evaluation.ts'

export interface Coaching { now: string; next: string }

/** The second and third "right now" lines, and the third "this time" line. */
const MORE: Record<Gap, [string, string, string]> = {
  pace: [
    'Play it back with your eyes closed. Notice the first place you wanted a moment to catch up.',
    'Play it back and count the full stops you can actually hear.',
    'This time, choose one sentence to say at half speed, and let the others be.',
  ],
  fluency: [
    'Play it back and notice what comes just before each filler. That is where a pause could go.',
    'Play back one stretch that flowed. Hear what you already did well there.',
    'This time, close your mouth for one breath whenever you need to think.',
  ],
  length: [
    'Play it back to the last sentence. Think of one thing you could have said after it.',
    'Play it back and find the point you could open up with an example.',
    'This time, after your answer, say "for example" and tell one small thing that happened.',
  ],
  structure: [
    'Play it back and notice where your main point first appears.',
    'Play back your last sentence. Decide whether it sounds like an ending.',
    'This time, say your point first, give one reason, then say the point again.',
  ],
  composure: [
    'Play back your opening and notice the moment it started to feel easier.',
    'Play back your first sentence. Decide whether you would keep it or choose another.',
    'This time, take one slow breath out before your first word.',
  ],
  clarity: [
    'Play it back once without looking at the screen. Notice any place you lose your own meaning.',
    'Play it back and pick the one sentence that came out best.',
    'This time, finish one idea completely before you begin the next.',
  ],
  audience: [
    'Play it back and picture a friend across the table. Notice where they would want to nod.',
    'Play back one sentence and decide who you were saying it to.',
    'This time, begin with a person’s name, real or made up, and tell them.',
  ],
  flow: [
    'Play back the sentence after your longest pause. You did carry on.',
    'Play it back and notice which words came right after you got stuck.',
    'This time, if you stop, say your last few words again and carry on from there.',
  ],
  expression: [
    'Play it back and pick one word that deserved more weight.',
    'Play back one sentence, then say it aloud again as if it surprised you.',
    'This time, let your voice rise on one question or surprise in your answer.',
  ],
  volume: [
    'Play it back at low volume and notice which words disappear first.',
    'Play back your strongest sentence and notice how it felt to say.',
    'This time, breathe in before each long sentence so there is air left for its end.',
  ],
  register: [
    'Play it back and pick one casual word you would swap in an interview.',
    'Play it back as if a new teacher were listening. Notice what you would keep.',
    'This time, answer as though you were introducing yourself to someone new.',
  ],
}

export const WORDINGS = 3

/** The wording for the next turn: `timesBefore` is how often this has come up. */
export function coachingFor(gap: Gap, timesBefore: number): Coaching {
  const [second, third, thirdNext] = MORE[gap]
  const all: Coaching[] = [
    { now: listenNowFor(gap), next: briefFor(gap, 1) },
    { now: second, next: briefFor(gap, WORDINGS) },
    { now: third, next: thirdNext },
  ]
  // The product's own first "length" pair says "ran out" twice over.
  if (gap === 'length') {
    all[0] = {
      now: 'Play back the last ten seconds. Notice whether your answer felt finished.',
      next: 'This time, keep going until the time ends by adding one thing that really happened to you.',
    }
    all[1].next = 'This time, plan two things to say instead of one, and treat the second as the real answer.'
  }
  return all[timesBefore % all.length]
}
