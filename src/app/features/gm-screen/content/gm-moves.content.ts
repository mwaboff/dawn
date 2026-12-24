import { GmPanelDef } from '../models/gm-panel.model';

export const GM_MOVES_PANELS: readonly GmPanelDef[] = [
  {
    id: 'spotlight',
    title: 'Spotlighting Adversaries',
    category: 'Combat',
    defaultOrder: 120,
    keywords: ['turn', 'initiative', 'action tracker', 'spend fear', 'monster turn', 'sprint', 'who goes first', 'relentless'],
    body: {
      blocks: [
        {
          kind: 'text',
          paragraphs: ['In the spotlight, an adversary might:'],
        },
        {
          kind: 'list',
          items: [
            'Move, as far as Close range, and make its standard attack',
            'Move, as far as Close range, and use one of its actions',
            'Clear a temporary condition or effect',
            'Dash to another part of the battlefield',
          ],
        },
        {
          kind: 'callout',
          tone: 'fear',
          text: 'For 1 Fear, spotlight one more adversary in the fight.',
        },
        {
          kind: 'keyValue',
          entries: [
            { key: 'Once per turn', value: 'An adversary normally gets the spotlight only once in a GM turn.' },
            {
              key: 'Relentless (X)',
              value: 'Up to X times in a GM turn. Each spotlight after the turn’s first costs Fear as usual.',
            },
            {
              key: 'Spotlighted by a feature',
              value:
                'No Fear beyond what the feature itself asks for. Until that adversary has acted, no other feature can spotlight anyone. If you run the fight on Oh Sheet, don’t press its Spotlight button: that would take 1 Fear more.',
            },
          ],
        },
      ],
    },
  },
  {
    id: 'gm-moves-triggers',
    title: 'When to Make a GM Move',
    category: 'GM Moves',
    defaultOrder: 130,
    keywords: ['trigger', 'gm turn', 'golden opportunity', 'when do I go'],
    body: {
      blocks: [
        {
          kind: 'text',
          paragraphs: ['Make a move when:'],
        },
        {
          kind: 'list',
          items: [
            'A player’s action roll comes up with Fear',
            'An action roll fails',
            'A PC does something with consequences',
            'The PCs hand you a golden opportunity',
            'The table waits on you for what comes next',
          ],
        },
        {
          kind: 'callout',
          tone: 'fear',
          text: 'Spend 1 Fear to interrupt the players with a move, or to add one more GM move.',
        },
      ],
    },
  },
  {
    id: 'example-gm-moves',
    title: 'Example GM Moves',
    category: 'GM Moves',
    defaultOrder: 210,
    keywords: [
      'soft move',
      'hard move',
      'consequence',
      'complication',
      'inspiration',
      'split',
      'capture',
      'collateral',
      'reveal',
      'threat',
      'off-screen',
    ],
    body: {
      blocks: [
        {
          kind: 'list',
          items: [
            'Let the world respond',
            'Ask something, then run with the reply',
            'Have an NPC follow their motive',
            'Pull the PCs into action through their goals',
            'Hint at trouble closing in off screen',
            'Uncover bad news or a surprise danger',
            'Separate the party',
            'Have a PC mark Stress for what they did',
            'Act where the characters can’t see it',
            'Show what else gets damaged',
            'Clear a temporary condition or effect',
            'Change the environment',
            'Spotlight an adversary',
            'Seize a person or thing that matters',
            'Work a PC’s backstory against them',
            'Close off an opportunity forever',
          ],
        },
      ],
    },
  },
];
