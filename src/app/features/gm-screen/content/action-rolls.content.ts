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
      'critical hit',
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
            ['Critical Success', 'It works, plus a little extra.', 'PC gains 1 Hope and clears 1 Stress.'],
            ['Success with Hope', 'It works.', 'PC gains 1 Hope.'],
            ['Success with Fear', 'It works, but at a cost or with a consequence.', 'GM gains 1 Fear.'],
            ['Failure with Hope', 'It probably doesn’t work, and there’s a consequence.', 'PC gains 1 Hope.'],
            ['Failure with Fear', 'It doesn’t work, and things go very badly.', 'GM gains 1 Fear.'],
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
              value: 'You slip by unseen, though your muddy prints will tell the next patrol someone did.',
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
    keywords: ['dc', 'target number', 'trait roll', 'very easy', 'nearly impossible', 'how hard should it be'],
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
            { key: 'Far', value: '30–100 feet. Under pressure, a PC needs an Agility Roll to get this far; an adversary uses its whole action, no roll.' },
            { key: 'Very Far', value: '100–300 feet. Under pressure, a PC needs an Agility Roll to get this far; an adversary uses its whole action, no roll.' },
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
            ['Advantage', 'Roll a second d20; keep the higher.', 'Roll a d6 advantage die and add it.'],
            [
              'Disadvantage',
              'Roll a second d20; keep the lower.',
              'Roll a d6 disadvantage die and subtract it.',
            ],
          ],
        },
        {
          kind: 'list',
          items: [
            'Advantage and disadvantage cancel one for one: 2 advantage and 1 disadvantage leave 1 advantage. More of the same kind doesn’t add up.',
            'When allies help, each rolls a d6; only the highest counts.',
          ],
        },
      ],
    },
  },
];
