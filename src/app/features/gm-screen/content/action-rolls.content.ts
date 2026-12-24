import { GmPanelDef } from '../models/gm-panel.model';

export const ACTION_ROLL_PANELS: readonly GmPanelDef[] = [
  {
    id: 'action-roll-results',
    title: 'Action Roll Results',
    category: 'Rolls & Resolution',
    defaultOrder: 10,
    keywords: [
      'crit',
      'critical',
      'duality dice',
      'hope die',
      'fear die',
      'outcome',
      'consequence',
      'gm turn',
    ],
    body: {
      blocks: [
        {
          kind: 'callout',
          tone: 'neutral',
          text: 'The GM takes a turn on a success with Fear, a failure with Hope, and a failure with Fear.',
        },
        {
          kind: 'table',
          dense: true,
          headers: ['Result', 'Outcome', 'Resource'],
          rows: [
            ['Critical Success', 'They get what they want and a little extra.', 'PC gains a Hope and clears a Stress.'],
            ['Success with Hope', 'They get what they want.', 'PC gains a Hope.'],
            ['Success with Fear', 'They get what they want, but it comes with a cost or consequence.', 'GM gains a Fear.'],
            ['Failure with Hope', 'They probably don’t get what they want, and there is a consequence.', 'PC gains a Hope.'],
            ['Failure with Fear', 'They don’t get what they want, and things go very badly.', 'GM gains a Fear.'],
          ],
        },
      ],
    },
  },
  {
    id: 'roll-result-examples',
    title: 'Roll Results in Play',
    category: 'Rolls & Resolution',
    defaultOrder: 12,
    keywords: ['example', 'worked example', 'narrate', 'describe', 'inspiration', 'how it sounds'],
    body: {
      blocks: [
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Critical Success',
              value: 'You pick the lock in silence — and spot the ledger inside, open to the name you came for.',
            },
            {
              key: 'Success with Hope',
              value: 'You talk your way past the guard, and they let slip when the shift changes.',
            },
            {
              key: 'Success with Fear',
              value: 'You stay hidden, but leave a footprint the next patrol will find.',
            },
            {
              key: 'Failure with Hope',
              value: 'The ward holds against you — but its sigils tell you who set it.',
            },
            {
              key: 'Failure with Fear',
              value: 'You misread the ritual text, and something on the other side of it notices you.',
            },
          ],
        },
      ],
    },
  },
  {
    id: 'difficulty',
    title: 'Difficulty Ladder',
    category: 'Rolls & Resolution',
    defaultOrder: 20,
    keywords: ['dc', 'target number', 'trait roll', 'very easy', 'nearly impossible'],
    body: {
      blocks: [
        {
          kind: 'table',
          dense: true,
          headers: ['Difficulty', 'Description'],
          rows: [
            ['5', 'Very Easy'],
            ['10', 'Easy'],
            ['15', 'Average'],
            ['20', 'Hard'],
            ['25', 'Very Hard'],
            ['30', 'Nearly Impossible'],
          ],
        },
        {
          kind: 'text',
          paragraphs: [
            'Call for a roll by naming the trait, and the Difficulty when it is set in advance — for example “Presence Roll” or “Agility Roll (12)”.',
          ],
        },
      ],
    },
  },
  {
    id: 'range',
    title: 'Range',
    category: 'Rolls & Resolution',
    defaultOrder: 30,
    keywords: ['melee', 'very close', 'close', 'far', 'very far', 'distance', 'movement', 'feet'],
    body: {
      blocks: [
        {
          kind: 'keyValue',
          entries: [
            { key: 'Melee', value: 'Touch, up to 5 feet.' },
            { key: 'Very Close', value: '5–10 feet. You can move this far with an action.' },
            { key: 'Close', value: '10–30 feet. You can move this far with an action.' },
            { key: 'Far', value: '30–100 feet. Moving this far requires an Agility Roll.' },
            { key: 'Very Far', value: '100–300 feet. Moving this far requires an Agility Roll.' },
          ],
        },
      ],
    },
  },
  {
    id: 'advantage',
    title: 'Advantage & Disadvantage',
    category: 'Rolls & Resolution',
    defaultOrder: 40,
    keywords: ['d6', 'advantage die', 'disadvantage die', 'stack', 'cancel', 'd20'],
    body: {
      blocks: [
        {
          kind: 'table',
          headers: ['', 'GM', 'Player'],
          rows: [
            ['Advantage', 'Roll an additional d20 and take the higher result.', 'Add a d6 advantage die to the roll.'],
            [
              'Disadvantage',
              'Roll an additional d20 and take the lower result.',
              'Subtract a d6 disadvantage die from the roll.',
            ],
          ],
        },
        {
          kind: 'list',
          items: [
            'Advantage and disadvantage stack, and cancel each other out one for one — e.g. 2 advantage + 1 disadvantage = 1 advantage.',
            'If more than one advantage die is being used on the roll, they only take the highest result.',
          ],
        },
      ],
    },
  },
];
