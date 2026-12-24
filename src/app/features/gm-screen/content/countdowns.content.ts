import { GmPanelDef } from '../models/gm-panel.model';

/** The countdown rules: a topic of its own, and "How countdowns work" in the countdown windows. */
export const COUNTDOWN_PANELS: readonly GmPanelDef[] = [
  {
    id: 'countdowns',
    title: 'Countdowns',
    category: 'GM Moves',
    defaultOrder: 220,
    keywords: ['progress countdown', 'consequence countdown', 'long-term countdown', 'loop', 'tick', 'chase', 'timer', 'clock'],
    parts: [
      { label: 'Ticking', block: 1 },
      { label: 'Setting one up', block: 4 },
      { label: 'Chases', block: 9 },
    ],
    body: {
      blocks: [
        {
          kind: 'text',
          paragraphs: [
            'Use a countdown to keep time on something coming: an event, a consequence, an adversary’s move. Set a number and tick it down. At 0 it happens, as soon as the roll that got it there is resolved.',
          ],
        },
        {
          kind: 'keyValue',
          entries: [
            { key: 'Standard', value: 'Tick down 1 for each action roll a player makes.' },
            { key: 'Progress / Consequence', value: 'Tick by the roll’s outcome, using the table below.' },
            { key: 'Long-term', value: 'Usually tick down 1 on a long rest.' },
          ],
        },
        {
          kind: 'table',
          dense: true,
          headers: ['Roll Result', 'Progress', 'Consequence'],
          rows: [
            ['Failure with Fear', '—', 'Tick down 3'],
            ['Failure with Hope', '—', 'Tick down 2'],
            ['Success with Fear', 'Tick down 1', 'Tick down 1'],
            ['Success with Hope', 'Tick down 2', '—'],
            ['Critical Success', 'Tick down 3', '—'],
          ],
        },
        {
          kind: 'text',
          paragraphs: [
            'Progress countdowns run toward something good, consequence countdowns toward something bad.',
            'A looping countdown starts over once its effect fires. An increasing one starts 1 higher each time, a decreasing one 1 lower. When a decreasing one’s start reaches 0, something big happens.',
          ],
        },
        { kind: 'text', paragraphs: ['Three things to decide'] },
        {
          kind: 'keyValue',
          entries: [
            { key: 'Activation', value: 'What moment in the fiction starts it? "The PCs sneak into the enemy camp."' },
            {
              key: 'Advancement',
              value: 'What makes it tick down? Every action roll, or only certain roll results.',
            },
            { key: 'Effect', value: "What happens at 0? An enemy's big move, reinforcements, the bridge finally giving way." },
          ],
        },
        {
          kind: 'text',
          paragraphs: [
            'You can tell the players outright ("The army marches when this runs out") or only hint at it ("the bridge creaks and sags"). Showing the number builds tension; hiding it keeps them guessing.',
            'How many segments',
          ],
        },
        {
          kind: 'keyValue',
          entries: [
            { key: '2–4', value: 'Something that should land soon, regardless of how the players roll.' },
            { key: '5+', value: 'A powerful move or event that builds across a whole scene.' },
            { key: '5–10', value: 'Typical for progress and consequence countdowns.' },
            { key: '4–12', value: 'Typical for a long-term countdown spanning sessions.' },
          ],
        },
        {
          kind: 'text',
          paragraphs: ['Running several at once gets complicated — in most fights only one adversary runs a countdown.'],
        },
        {
          kind: 'text',
          paragraphs: [
            'Running a chase',
            "Make two countdowns of the same size — a Progress one for your party and a Consequence one for the other side. Start the pursuers' at full, and start the escaping side's lower, by however much of a head start they have:",
          ],
        },
        {
          kind: 'keyValue',
          entries: [
            { key: '1 lower', value: 'A small lead.' },
            { key: '3 lower', value: 'A decent lead.' },
            { key: '5 lower', value: 'A substantial lead.' },
          ],
        },
        {
          kind: 'text',
          paragraphs: [
            "So when the party is the one fleeing, theirs is the countdown that starts lower. Every action roll advances the countdowns off the table above: successes move the party's, failures move the other side's, and a success with Fear moves both. Whichever reaches 0 first decides how the chase ends. The bigger the starting number, the longer the chase runs.",
            "Decide what one tick means up front — a range band in a market chase, or several miles across open country. For the roll Difficulty, start from the adversary's Difficulty and adjust for the terrain and the fiction.",
          ],
        },
      ],
    },
  },
];
