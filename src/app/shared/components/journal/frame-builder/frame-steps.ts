/** What the page of a frame is made of, in the order of the page. */
export type FramePartId = 'about' | 'feel' | 'before' | 'rules' | 'scene' | 'untold' | 'questions';

export interface FramePart {
  readonly id: FramePartId;
  readonly heading: string;
  /** Hidden from players also once the page is shared, unless the GM decides otherwise. */
  readonly isForGm?: boolean;
}

export const FRAME_PARTS: readonly FramePart[] = [
  { id: 'about', heading: 'What it is about' },
  { id: 'feel', heading: 'How it feels' },
  { id: 'before', heading: 'What came before' },
  { id: 'rules', heading: 'Rules of its own' },
  { id: 'scene', heading: 'First scene', isForGm: true },
  { id: 'untold', heading: 'What they aren’t told', isForGm: true },
  { id: 'questions', heading: 'Questions for the players' },
];

export interface FrameField {
  readonly part: FramePartId;
  /** Without one the question itself says what to write. */
  readonly label?: string;
}

export interface FrameStep {
  readonly question: string;
  /** Asks for the name of the frame as well. */
  readonly hasName?: boolean;
  /** Something to pick from, for the part of the first field. */
  readonly choices?: { readonly kind: 'words' | 'sentences'; readonly texts: readonly string[] };
  readonly fields: readonly FrameField[];
  /** Shown one at a time, for a GM who is stuck. */
  readonly ideas?: readonly string[];
}

export const FRAME_STEPS: readonly FrameStep[] = [
  {
    question: 'What is it about?',
    hasName: true,
    fields: [{ part: 'about', label: 'Two or three sentences you’d say to a friend' }],
    ideas: [
      'Start with a place, and what is wrong with it.',
      'What could the party do here that they couldn’t do anywhere else?',
      'Who likes things the way they are, and who doesn’t?',
    ],
  },
  {
    question: 'How should it feel?',
    choices: {
      kind: 'words',
      texts: ['Bittersweet', 'Cozy', 'Cruel', 'Eerie', 'Funny', 'Hopeful', 'Lonely', 'Mysterious', 'Quiet', 'Strange', 'Tense', 'Wild'],
    },
    fields: [{ part: 'feel', label: 'Or in your own words' }],
  },
  {
    question: 'What happened before the first scene?',
    fields: [{ part: 'before' }],
    ideas: [
      'What was normal, until it wasn’t?',
      'Who still talks about it, and who changes the subject?',
      'What did people lose that they want back?',
    ],
  },
  {
    question: 'Does it need rules of its own?',
    fields: [{ part: 'rules' }],
    ideas: [
      'Most don’t. If nothing comes to mind, go on.',
      'Is there something the party can run out of here?',
      'What is easier here than it should be, and what is harder?',
    ],
  },
  {
    question: 'How does it begin?',
    fields: [
      { part: 'scene', label: 'Who asks the party for help, and with what?' },
      { part: 'untold', label: 'What aren’t they told?' },
    ],
    ideas: [
      'Where is everyone when it starts, and who is late?',
      'What can’t wait until tomorrow?',
      'What does the one who asks leave out?',
    ],
  },
  {
    question: 'What do you want to ask the players?',
    choices: {
      kind: 'sentences',
      texts: [
        'What does your character want, but wouldn’t say out loud?',
        'Whose door could you knock on in the middle of the night?',
        'What do most people here believe that you know is wrong?',
        'Which two of you have met before, and what went wrong?',
        'What should stay out of our game?',
      ],
    },
    fields: [{ part: 'questions', label: 'Your own questions, each on a line' }],
  },
];
