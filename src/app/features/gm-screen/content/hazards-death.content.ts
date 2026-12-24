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
    keywords: ['dying', 'dead', 'scar', 'unconscious', 'last hit point', 'retire', 'veil of death', 'knock out', 'knocked out', 'death saving throw', '0 hp'],
    body: {
      blocks: [
        {
          kind: 'callout',
          tone: 'fear',
          text: 'Marked your last Hit Point? You have to make a death move.',
        },
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Blaze of Glory',
              value: 'Take one action the GM agrees to. It critically succeeds, then the PC dies.',
            },
            {
              key: 'Avoid Death',
              value:
                'The PC goes unconscious; until they wake they can’t move, act or be targeted by attacks. Say with the player how things get worse. Then roll the Hope Die. At or under the PC’s level means a scar: cross out a Hope slot, and with none left, retire the character. An ally clearing at least 1 of the PC’s Hit Points wakes them; if none does, they stay out until the party completes a long rest.',
            },
            {
              key: 'Risk It All',
              value:
                'Roll the Duality Dice. With Hope: stay standing and clear the Hope Die’s value, split between Hit Points and Stress as you like. With Fear: your character passes beyond the veil of death. Critical success: clear every Hit Point and all Stress.',
            },
          ],
        },
      ],
    },
  },
];
