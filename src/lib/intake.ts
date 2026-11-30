/**
 * Three self-check questions, and what each answer changes.
 *
 * These are our own plain questions for choosing where to start. They are not a
 * validated anxiety scale, they give no score, and the student is never told
 * what kind of speaker they are.
 */

export type Worry = 'blank' | 'judged' | 'shake' | 'runout'

export interface Answers {
  /** 0 mostly calm … 3 avoids speaking if possible. */
  feel: number
  /** 0 only alone … 3 a whole class. */
  room: number
  worry: Worry
}

export interface Question {
  key: keyof Answers
  text: string
  options: Array<{ label: string; value: number | Worry }>
}

export const QUESTIONS: Question[] = [
  {
    key: 'feel',
    text: 'When you have to speak in front of others, how do you feel?',
    options: [
      { label: 'Mostly calm', value: 0 },
      { label: 'A little nervous', value: 1 },
      { label: 'Very nervous', value: 2 },
      { label: 'I avoid it if I can', value: 3 },
    ],
  },
  {
    key: 'room',
    text: 'Who could you speak in front of today?',
    options: [
      { label: 'Only myself, on my phone', value: 0 },
      { label: 'One person I trust', value: 1 },
      { label: 'A small group', value: 2 },
      { label: 'A whole class', value: 3 },
    ],
  },
  {
    key: 'worry',
    text: 'What worries you most when you speak?',
    options: [
      { label: 'My mind going blank', value: 'blank' },
      { label: 'Being judged or laughed at', value: 'judged' },
      { label: 'My voice or hands shaking', value: 'shake' },
      { label: 'Running out of things to say', value: 'runout' },
    ],
  },
]

/**
 * Which questions to start with. It leans gentle: either strong nerves or
 * "only myself" is enough to start with familiar topics, so that the first
 * attempt is one the student can manage.
 */
export function startingLevel(a: Answers | null): 1 | 2 | 3 {
  if (!a || a.feel >= 2 || a.room === 0) return 1
  if (a.feel === 0 && a.room === 3) return 3
  return a.room >= 2 ? 2 : 1
}

export const LEVEL_TOPICS: Record<1 | 2 | 3, string> = {
  1: 'familiar things from your own life',
  2: 'short stories and things you can explain',
  3: 'opinions you can argue for',
}

/** For each worry: the thought to reframe, and the warm-ups that help with it. */
export const WORRIES: Record<Worry, { reframe: string; skills: string[]; helps: string }> = {
  blank: {
    reframe: 'I will freeze and forget everything.',
    skills: ['structure', 'composure'],
    helps: 'having a first line and a shape to hold on to',
  },
  judged: {
    reframe: 'They will laugh at me.',
    skills: ['composure', 'expression'],
    helps: 'staying steady while people are listening',
  },
  shake: {
    reframe: 'My voice will shake and everyone will hear it.',
    skills: ['composure', 'pace', 'pause'],
    helps: 'breathing, pausing and slowing down',
  },
  runout: {
    reframe: 'I will run out of things to say and there will be silence.',
    skills: ['structure', 'pause'],
    helps: 'keeping going, and being fine with a pause',
  },
}
