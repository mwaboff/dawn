import { GmPanelDef } from '../models/gm-panel.model';

export const CONDITIONS_TRAITS_PANELS: readonly GmPanelDef[] = [
  {
    id: 'conditions',
    title: 'Conditions',
    category: 'Conditions & Resources',
    defaultOrder: 60,
    keywords: ['hidden', 'restrained', 'vulnerable', 'temporary', 'clear a condition', 'stealth', 'out of sight', 'hiding', 'knock down', 'prone'],
    body: {
      blocks: [
        {
          kind: 'keyValue',
          entries: [
            {
              key: 'Hidden',
              value:
                'You’re Hidden while no foe can see you or knows where you are, and rolls against you have disadvantage. It ends once a foe moves somewhere they’d see you, you cross into a foe’s line of sight, or you attack.',
            },
            {
              key: 'Restrained',
              value:
                'You can’t move until it’s cleared, though you can still act from where you are.',
            },
            {
              key: 'Vulnerable',
              value:
                'You’re in a bad spot in the story. When it happens to anyone, players and GM should work out together what caused it. While you’re Vulnerable, every roll that targets you has advantage.',
            },
            {
              key: 'Temporary Conditions — GM',
              value:
                'To have an adversary shake off a temporary condition, make a GM move of it: spotlight it and show how. No roll, but that takes up its spotlight. Where the story allows, you may end the condition another way.',
            },
            {
              key: 'Temporary Conditions — Player',
              value:
                'You can try to shake off a temporary condition with an action roll. The GM sets the Difficulty, and may ask for some other way instead. As with any action roll, say what you do and talk it through in the story.',
            },
          ],
        },
      ],
    },
  },
  {
    id: 'traits',
    title: 'Character Traits',
    category: 'Conditions & Resources',
    defaultOrder: 70,
    keywords: [
      'agility',
      'strength',
      'finesse',
      'instinct',
      'presence',
      'knowledge',
      'trait roll',
      'stealth',
      'intimidate',
      'persuade',
      'ride',
      'perception',
      'insight',
      'lockpicking',
      'pick lock',
      'sprint',
      'persuasion',
      'deception',
      'athletics',
      'investigation',
      'survival',
      'perception check',
      'sneak past a guard',
      'lie to a guard',
      'break a door',
      'intimidation',
      'navigation',
      'performance',
      'analysis',
      'comprehension',
      'tinkering',
      'acrobatics',
      'arcana',
      'history',
    ],
    body: {
      blocks: [
        {
          kind: 'table',
          dense: true,
          headers: ['Trait', 'Verbs', 'Covers'],
          rows: [
            ['Agility', 'Sprint, Leap, Maneuver', 'Running, climbing, jumping, balance'],
            ['Strength', 'Lift, Smash, Grapple', 'Forcing doors, heavy loads, standing firm'],
            ['Finesse', 'Control, Hide, Tinker', 'Sneaking, riding, delicate tool work'],
            ['Instinct', 'Perceive, Sense, Navigate', 'Spotting danger or lies, tracking'],
            ['Presence', 'Charm, Perform, Deceive', 'Persuading, lying, intimidating'],
            ['Knowledge', 'Recall, Analyze, Comprehend', 'Facts, clues, patterns, learning'],
          ],
        },
        {
          kind: 'callout',
          tone: 'neutral',
          text: 'The player says what they do and can suggest a trait. The GM has the final say. The verbs are examples, not limits.',
        },
        {
          kind: 'keyValue',
          entries: [
            { key: 'On the roll', value: 'Add the trait to an action roll. A negative trait subtracts.' },
            { key: 'Starting spread', value: '+2, +1, +1, 0, 0, −1, placed in any order.' },
            {
              key: 'Attacks and spells',
              value:
                'The weapon sets the trait. A Spellcast Roll uses the subclass’s Spellcast trait. Unarmed is Strength or Finesse, unless the GM allows another.',
            },
            {
              key: 'Features tied to a trait',
              value:
                'A feature that affects, say, an Agility Roll also affects attacks and spells that use Agility.',
            },
            {
              key: 'Adversaries and NPCs',
              value: 'They have no traits. Roll a d20 for them. For 1 Fear, a fitting Experience of theirs adds its bonus.',
            },
            {
              key: 'Example Difficulties',
              value: 'A table for each trait is on pages 158–159 of the core rulebook.',
            },
          ],
        },
      ],
    },
  },
  {
    id: 'hope-fear',
    title: 'Spending Hope & Fear',
    category: 'Conditions & Resources',
    defaultOrder: 80,
    keywords: [
      'experience',
      'tag team',
      'hope feature',
      'fear feature',
      'interrupt',
      'spotlight',
      'starting fear',
      'maximum fear',
      'maximum hope',
      'gm fear',
    ],
    body: {
      blocks: [
        { kind: 'text', paragraphs: ['A roll with Hope earns that player 1 Hope. A PC has room for 6, or fewer with scars. Players can spend Hope to:'] },
        {
          kind: 'list',
          items: ['Help an Ally', 'Utilize an Experience', 'Initiate a Tag Team Roll', 'Activate a Hope Feature'],
        },
        { kind: 'text', paragraphs: ['A roll with Fear gives the GM 1 Fear. Unless a feature costs more, 1 Fear lets you:'] },
        {
          kind: 'list',
          items: [
            'Interrupt the players with a move',
            'Add one more GM move',
            'Spotlight one more adversary in a fight',
            'Use an adversary’s Fear Feature',
            'Use an environment’s Fear Feature',
            'Add an adversary’s Experience to its roll, or to the Difficulty of a roll against it',
          ],
        },
        {
          kind: 'callout',
          tone: 'fear',
          text: 'Begin a campaign with 1 Fear for each PC. The most you can hold is 12, and what is left when a session ends waits for the next one.',
        },
      ],
    },
  },
  {
    id: 'stress',
    title: 'Stress',
    category: 'Conditions & Resources',
    defaultOrder: 90,
    keywords: ['mark stress', 'clear stress', 'recall cost', 'vulnerable', 'last stress', 'full stress'],
    body: {
      blocks: [
        {
          kind: 'list',
          items: [
            'Adversaries, complications and GM moves can all make a PC mark Stress.',
            'Swapping a domain card outside of a rest costs Stress equal to the card’s Recall Cost.',
            'Marking your last Stress makes you Vulnerable until you clear 1 or more.',
            'Forced to mark more Stress than you have slots for? The overflow costs 1 Hit Point, however big it is. Without enough free slots, you can’t choose a move that costs Stress.',
          ],
        },
      ],
    },
  },
];
