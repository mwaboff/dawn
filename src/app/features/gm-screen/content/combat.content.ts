import { GmPanelDef } from '../models/gm-panel.model';

export const COMBAT_PANELS: readonly GmPanelDef[] = [
  {
    id: 'damage-thresholds',
    title: 'Damage, Thresholds & Armor',
    category: 'Combat',
    defaultOrder: 50,
    keywords: [
      'minor',
      'major',
      'severe',
      'hp',
      'hit points',
      'armor slot',
      'armor score',
      'proficiency',
      'crit',
      'critical damage',
      'resistance',
      'immunity',
      'direct damage',
    ],
    body: {
      blocks: [
        {
          kind: 'table',
          headers: ['Damage', 'Severity', 'Hit Points marked'],
          rows: [
            ['Below the Major threshold', 'Minor damage', '1'],
            ['At or above the Major threshold', 'Major damage', '2'],
            ['At or above the Severe threshold', 'Severe damage', '3'],
          ],
        },
        {
          kind: 'text',
          paragraphs: [
            'When a weapon attack succeeds, roll as many damage dice as your Proficiency, total them, then add modifiers. For example, a d6+3 weapon at Proficiency 2 rolls 2d6+3.',
            'On a critical success, take the maximum your damage dice can show, then roll damage as normal and add that on top.',
            'Adversaries roll the damage in their stat block. On a natural 20 attack, they add the highest possible dice result to a normal damage roll.',
          ],
        },
        {
          kind: 'callout',
          tone: 'neutral',
          text:
            'Your Armor Score is the number of Armor Slots you have. Each time you take damage, you may mark 1 of them, no more, to lower the severity by one threshold.',
        },
        {
          kind: 'keyValue',
          entries: [
            { key: 'Physical damage', value: 'Blades, bows, and blows.' },
            { key: 'Magic damage', value: 'Spells.' },
            {
              key: 'Direct damage',
              value: 'Armor Slots can’t soften it, whether it’s physical or magic (poison, for one).',
            },
            { key: 'Resistance', value: 'Halve the damage, rounding up.' },
            { key: 'Immunity', value: 'Take no damage.' },
          ],
        },
      ],
    },
  },
  {
    id: 'attacks',
    title: 'Attack & Spellcast Rolls',
    category: 'Rolls & Resolution',
    defaultOrder: 100,
    keywords: ['evasion', 'attack modifier', 'unarmed', 'throwing', 'spellcast trait', 'd20', 'duality dice', 'nat 20'],
    body: {
      blocks: [
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Adversary attacks',
              value:
                'Roll a d20 and add the adversary’s attack modifier. It hits if the total meets or beats the target’s Evasion. A natural 20 always succeeds and deals extra damage.',
            },
            {
              key: 'PC attacks',
              value:
                'Roll the Duality Dice plus the attack’s trait (say, Strength +3). Decide on Experiences (1 Hope each), class abilities and the like before rolling. It hits if the total meets or beats the adversary’s Difficulty.',
            },
            { key: 'Unarmed attacks', value: 'Roll with Strength or Finesse. Damage is physical: one d4 per point of Proficiency.' },
            { key: 'Throwing', value: 'A Very Close attack roll made with Finesse.' },
            { key: 'Several targets', value: 'Only if the attack or feature allows it. Roll once and check the total against each target.' },
            {
              key: 'Spellcast Rolls',
              value:
                'An action roll using the character’s Spellcast trait. It may be an attack, or face a set Difficulty, written like “Spellcast Roll (14)”.',
            },
          ],
        },
      ],
    },
  },
  {
    id: 'teamwork-rolls',
    title: 'Help, Group, Tag Team & Reaction Rolls',
    category: 'Rolls & Resolution',
    defaultOrder: 110,
    keywords: ['assist', 'd6', 'advantage die', 'leader', 'nominate', '3 hope', 'reaction', 'group check', 'saving throw', 'help a friend'],
    body: {
      blocks: [
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Help an Ally',
              value: 'For 1 Hope, roll a d6 advantage die for an ally’s action roll. Several can help, but only the highest die counts. Not on reaction rolls.',
            },
            {
              key: 'Group Action Roll',
              value:
                'Nominate one PC to lead. Everyone else taking part makes a reaction roll first. The leader then makes the action roll, with +1 for each of those that succeeded and −1 for each that failed.',
            },
            {
              key: 'Tag Team Roll',
              value:
                'Once a session, each player may spend 3 Hope to start a Tag Team Roll with another PC. With that PC’s player, describe how your actions combine. Each of you makes an action roll, then you pick one to stand for you both. With Hope, both PCs gain a Hope; with Fear, the GM gets 1 Fear for each of them. If it’s a successful attack, both roll damage and total it together; should the damage types differ (physical or magic), you decide which one applies.',
            },
            {
              key: 'Reaction Rolls',
              value:
                'Rolled like action rolls, but they generate no Hope, no Fear and no extra GM moves. Name the trait and Difficulty to call for one: “Agility Reaction (14) to dive clear.” On a critical success the PC also escapes what a plain success would still cost, be it damage or Stress. It clears no Stress. Nobody can Help an Ally here.',
            },
          ],
        },
      ],
    },
  },
];
