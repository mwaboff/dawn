import { GmPanelDef } from '../models/gm-panel.model';

export const HAZARDS_DEATH_PANELS: readonly GmPanelDef[] = [
  {
    id: 'environment-hazards',
    title: 'Cover, Darkness, Underwater & Falling',
    category: 'Hazards & Death',
    defaultOrder: 150,
    keywords: [
      'line of sight',
      'obscured',
      'concealment',
      'dark',
      'swim',
      'drowning',
      'hold breath',
      'fall damage',
      'collision',
      'terrain',
    ],
    parts: [
      { label: 'Cover and darkness', block: 0 },
      { label: 'Underwater', block: 1 },
      { label: 'Falling', block: 3 },
    ],
    body: {
      blocks: [
        {
          kind: 'keyValue',
          entries: [
            { key: 'Cover', value: 'Attack rolls made at disadvantage.' },
            { key: 'Out of Sight', value: "Can't be targeted unless by an area of effect." },
            { key: 'Darkness', value: 'Raised Difficulty or disadvantage.' },
          ],
        },
        {
          kind: 'text',
          paragraphs: ['Moving and Fighting Underwater'],
        },
        {
          kind: 'list',
          items: [
            'Attack rolls have disadvantage, except for creatures at home in the water',
            'Holding breath: for those who can’t breathe water, start a countdown at 3 or higher',
            'Every time any PC acts underwater, count it down by 1',
            'A failed roll or one with Fear lets you use your move to take off 1 more (2 if it was both)',
            'After it runs out, every action by a PC who is still submerged costs them 1 Stress',
          ],
        },
        {
          kind: 'text',
          paragraphs: ['Falling and Collision Damage'],
        },
        {
          kind: 'table',
          dense: true,
          headers: ['Distance', 'Damage'],
          rows: [
            ['Very Close', '1d10+3'],
            ['Close', '1d20+5'],
            ['Far or Very Far', '1d100+15 or death'],
            ['Collision', '1d20+5 direct'],
          ],
        },
      ],
    },
  },
  {
    id: 'death-moves',
    title: 'Death Moves',
    category: 'Hazards & Death',
    defaultOrder: 160,
    keywords: ['dying', 'dead', 'scar', 'unconscious', 'last hit point', 'retire', 'veil of death'],
    body: {
      blocks: [
        {
          kind: 'callout',
          tone: 'fear',
          text: 'When you mark your last Hit Point, you must make a death move.',
        },
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Blaze of Glory',
              value: 'Take one action, which automatically critically succeeds, then the PC dies.',
            },
            {
              key: 'Avoid Death',
              value:
                'The PC drops unconscious. Roll your Hope Die; if its value is equal to or under the PC’s level, they gain a scar — cross out one Hope slot, and when they have no Hope slots left, retire the character. One Hit Point cleared by an ally is enough to wake them; otherwise they stay out until the party completes a long rest.',
            },
            {
              key: 'Risk It All',
              value:
                'Roll your Duality Dice. With Hope: clear Hit Points or Stress equal to the Hope Die value. With Fear: your character crosses through the veil of death. On a critical success: clear all Hit Points and Stress.',
            },
          ],
        },
      ],
    },
  },
];
