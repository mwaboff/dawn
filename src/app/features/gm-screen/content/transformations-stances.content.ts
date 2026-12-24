import { GmPanelDef } from '../models/gm-panel.model';

export const TRANSFORMATIONS_STANCES_PANELS: readonly GmPanelDef[] = [
  {
    id: 'transformations',
    title: 'Transformations',
    category: 'Tables',
    defaultOrder: 190,
    keywords: [
      'hope and fear',
      'demigod',
      'ghost',
      'reanimated',
      'shapeshifter',
      'vampire',
      'werewolf',
      'narrative identity',
      'ancestry feature',
      'community feature',
    ],
    body: {
      blocks: [
        {
          kind: 'text',
          paragraphs: [
            'A Transformation is a narrative identity you grant a PC — any class, no level or class gate. A PC can hold only one at a time, and it does not count against their domain card loadout limit, same as an ancestry or community card.',
            'Each Transformation card has 2 features (usually one benefit, one drawback) and 6 backstory questions to answer with the player. It does not override normal damage or death rules unless its card says otherwise.',
          ],
        },
        {
          kind: 'table',
          headers: ['Transformation', 'Summary'],
          rows: [
            [
              'Demigod',
              '+1 to action rolls, reaction rolls, and damage rolls. Fail a roll: mark a Stress, or else the GM gets a Fear.',
            ],
            [
              'Ghost',
              'Resistant to physical damage, but takes double magic damage. Mark 2 Stress to pass through solid objects.',
            ],
            [
              'Reanimated',
              'Can clear HP in a rest only with remains from a creature that died recently. Can permanently mark HP to survive Risk It All.',
            ],
            [
              'Shapeshifter',
              'Can swap your ancestry during a rest via a downtime move; only one ancestry feature is active at a time.',
            ],
            [
              'Vampire',
              'Gains a Fangs bite attack. Before an action roll, can spend a Feed token (max 6 held) to make the Fear Die a d20. Loses one per long rest; with none, action and reaction rolls have disadvantage.',
            ],
            [
              'Werewolf',
              'After marking HP, can mark a Stress to enter Wolf Form: +1d10 to attack and damage rolls, but gaining a Hope also marks a Stress. Marking the last Stress in this form sets off Howling Rampage. The form lasts until then or a rest.',
            ],
          ],
        },
      ],
    },
  },
  {
    id: 'martial-stances',
    title: 'Martial Stances & Focus',
    category: 'Tables',
    defaultOrder: 200,
    keywords: [
      'hope and fear',
      'martial artist',
      'brawler',
      'stance fighter',
      'focus track',
      'instinct',
    ],
    body: {
      blocks: [
        {
          kind: 'text',
          paragraphs: [
            'The Martial Artist subclass of Brawler gets stances through its "Stance Fighter" foundation feature. They know 2 Tier 1 stances on pick, and choose one more (at their tier or lower) each time they level up.',
            'Focus: once per rest, in a calm moment, clear the Focus track, then roll d6s (as many as Instinct). The best single die, not the total, is your Focus. Max 6 Focus.',
            'Spend 1 Focus to shift into a known stance. Only one stance is active at a time.',
          ],
        },
        { kind: 'text', paragraphs: ['Your stance ends when:'] },
        {
          kind: 'list',
          items: [
            'You take Severe damage.',
            'You mark your last Hit Point.',
            'You shift into a different stance.',
            'The scene ends.',
          ],
        },
        {
          kind: 'table',
          dense: true,
          headers: ['Tier', 'Stance', 'Effect'],
          rows: [
            ['1', 'Favored', 'Add one trait you pick to damage rolls.'],
            ['1', 'Invigorating', 'When your attack succeeds, roll a d4; a 4 gives 1 Focus.'],
            [
              '1',
              'Quick',
              'You can spend 1 Focus or mark 1 Stress so your attack also targets one more creature in range.',
            ],
            ['1', 'Reliable', '+1 to attack rolls.'],
            [
              '2',
              'Aggressive',
              '-1 Evasion. Your successful attacks roll one extra damage die and drop the lowest.',
            ],
            [
              '2',
              'Anchored',
              '+2 to damage thresholds. While in it, nothing can force you to move.',
            ],
            [
              '2',
              'Defensive',
              'Attacks from Melee range roll with disadvantage against you, unless the attacker marks a Stress.',
            ],
            ['2', 'Otherworldly', 'Choose physical or magic damage when your attack succeeds.'],
            [
              '3',
              'Grappling',
              'On a Melee hit, you can spend 1 Focus or mark 1 Stress: temporarily Restrain the target, or throw it up to Close range.',
            ],
            ['3', 'Scary', 'Targets you successfully attack must mark a Stress.'],
            ['3', 'Stable', 'When you reduce damage, you can spend 1 Focus in place of an Armor Slot.'],
            ['3', 'Vigilant', 'When targeted, you may mark a Stress for +d6 Evasion against that attack.'],
            [
              '4',
              'Crushing',
              'When your damage is Severe, you may spend a Hope: the target marks 1 more Hit Point.',
            ],
            ['4', 'Exacting', 'A 1 on a damage die can count as that die’s maximum.'],
            ['4', 'Honed', 'Before an attack roll, you can spend 1 Focus for +1 Proficiency on that attack.'],
            [
              '4',
              'Isolating',
              'Attack with advantage when no other creature is within Very Close of you or your target.',
            ],
          ],
        },
      ],
    },
  },
];
