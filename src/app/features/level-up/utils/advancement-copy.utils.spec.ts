import { describe, expect, it } from 'vitest';
import { CharacterSheetView } from '../../character-sheet/models/character-sheet-view.model';
import { AdvancementChoice, AdvancementType, AvailableAdvancement } from '../models/level-up-api.model';
import { addBlockedReason, BOTH_SLOTS_USED, missingAdvancement, statChange, unfinishableReason } from './advancement-copy.utils';
import { areAdvancementsComplete, canAddAdvancement } from './advancement-selection.utils';

function option(type: AdvancementType, overrides: Partial<AvailableAdvancement> = {}): AvailableAdvancement {
  return {
    type, description: '', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 2,
    mutuallyExclusiveWith: [], unavailableReason: null, ...overrides,
  };
}

const AVAILABLE = [
  option('GAIN_HP'),
  option('BOOST_EVASION', { remaining: 1 }),
  option('GAIN_STRESS', { remaining: 0, unavailableReason: 'All slots for this option are used' }),
  option('UPGRADE_SUBCLASS', { mutuallyExclusiveWith: ['MULTICLASS'] }),
  option('BOOST_PROFICIENCY', { cost: 2, remaining: 1 }),
  option('MULTICLASS', { cost: 2, remaining: 1, mutuallyExclusiveWith: ['UPGRADE_SUBCLASS'] }),
];
const byType = (type: AdvancementType) => AVAILABLE.find(a => a.type === type)!;
const reason = (type: AdvancementType, ...chosen: AdvancementType[]) =>
  addBlockedReason(byType(type), chosen.map(t => ({ type: t })), AVAILABLE);

const SAME_TIER = { tierTransition: false, nextTier: 2 };
const TIER_2 = { tierTransition: true, nextTier: 2 };
const TIER_3 = { tierTransition: true, nextTier: 3 };

describe('addBlockedReason', () => {
  it('gives a reason exactly when the pick is refused', () => {
    const types = AVAILABLE.map(a => a.type);
    const selections: AdvancementChoice[][] = [
      [],
      ...types.map(a => [{ type: a }]),
      ...types.flatMap(a => types.map(b => [{ type: a }, { type: b }])),
    ];

    for (const chosen of selections) {
      for (const candidate of AVAILABLE) {
        const allowed = canAddAdvancement(candidate, chosen, AVAILABLE);
        expect(addBlockedReason(candidate, chosen, AVAILABLE) === null, `${candidate.type} after ${JSON.stringify(chosen)}`)
          .toBe(allowed);
      }
    }
  });

  it('repeats the server when an option is used up', () => {
    expect(reason('GAIN_STRESS')).toBe('All slots for this option are used');
  });

  it('names the pick in the way of a two-slot option', () => {
    expect(reason('MULTICLASS', 'BOOST_EVASION')).toBe('Needs both slots. Remove Boost Evasion to choose it.');
  });

  it('names an option it cannot be combined with, whichever was chosen first', () => {
    expect(reason('MULTICLASS', 'UPGRADE_SUBCLASS')).toBe('Cannot be combined with Upgrade Subclass.');
    expect(reason('UPGRADE_SUBCLASS', 'MULTICLASS')).toBe('Cannot be combined with Multiclass.');
  });

  it('says when both slots are used', () => {
    expect(reason('GAIN_HP', 'BOOST_PROFICIENCY')).toBe(BOTH_SLOTS_USED);
    expect(reason('MULTICLASS', 'MULTICLASS')).toBe(BOTH_SLOTS_USED);
  });

  it('says when the last one has been chosen but a slot is still open', () => {
    expect(reason('BOOST_EVASION', 'BOOST_EVASION')).toBe('You have already chosen this and have none left.');
  });
});

describe('missingAdvancement', () => {
  it.each<[string, AdvancementChoice[], string | null]>([
    ['nothing chosen', [], 'Choose your advancements to continue.'],
    ['one slot open', [{ type: 'GAIN_HP' }], 'Choose 1 more advancement to continue.'],
    ['a multiclass with no card', [{ type: 'MULTICLASS' }], 'Choose your new class to continue.'],
    ['a multiclass with no domain', [{ type: 'MULTICLASS', subclassCardId: 5 }], 'Choose your new domain to continue.'],
    ['an upgrade with no card', [{ type: 'UPGRADE_SUBCLASS' }, { type: 'GAIN_HP' }], 'Choose your subclass upgrade to continue.'],
    ['two finished picks', [{ type: 'GAIN_HP' }, { type: 'BOOST_EVASION' }], null],
    ['a finished multiclass', [{ type: 'MULTICLASS', subclassCardId: 5, multiclassDomainId: 3 }], null],
  ])('%s', (_, choices, expected) => {
    expect(missingAdvancement(choices, AVAILABLE)).toBe(expected);
  });

  it.each<[AdvancementChoice, string]>([
    [{ type: 'BOOST_TRAITS' }, 'Choose 2 traits to continue.'],
    [{ type: 'BOOST_TRAITS', traits: ['AGILITY'] }, 'Choose 1 more trait to continue.'],
    [{ type: 'BOOST_EXPERIENCES' }, 'Choose 2 Experiences to continue.'],
    [{ type: 'BOOST_EXPERIENCES', boostNewExperience: true }, 'Choose 1 more Experience to continue.'],
  ])('counts what is left of %o', (choice, expected) => {
    expect(missingAdvancement([choice], [option('BOOST_TRAITS'), option('BOOST_EXPERIENCES')])).toBe(expected);
  });

  it('is never empty while the step is incomplete', () => {
    const sameCardTwice: AdvancementChoice[] = [
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 1 }, { type: 'UPGRADE_SUBCLASS', subclassCardId: 1 },
    ];
    expect(areAdvancementsComplete(sameCardTwice, AVAILABLE)).toBe(false);
    expect(missingAdvancement(sameCardTwice, AVAILABLE)).toBe('Change your advancements to continue.');
  });
});

describe('statChange', () => {
  const sheet = {
    hitPointMax: { modified: 6 }, stressMax: { modified: 5 }, evasion: { base: 10, modified: 12 },
    proficiency: { modified: 1 }, comboDie: 'D6',
  } as CharacterSheetView;

  it('counts on from earlier picks of the same option', () => {
    expect(statChange('GAIN_HP', sheet, SAME_TIER, 1, 1)).toEqual({ stat: 'Hit Points', before: '7', after: '8' });
  });

  it('uses the Evasion shown on the sheet', () => {
    expect(statChange('BOOST_EVASION', sheet, SAME_TIER, 0, 1)).toEqual({ stat: 'Evasion', before: '12', after: '13' });
  });

  it('starts Proficiency from the automatic increase when the level-up enters a new tier', () => {
    expect(statChange('BOOST_PROFICIENCY', sheet, SAME_TIER, 0, 1)).toEqual({ stat: 'Proficiency', before: '1', after: '2' });
    expect(statChange('BOOST_PROFICIENCY', sheet, TIER_3, 0, 1)).toEqual({ stat: 'Proficiency', before: '2', after: '3' });
  });

  it('steps the Combo Die by size', () => {
    expect(statChange('UPGRADE_COMBO_DIE', sheet, SAME_TIER, 0, 1)).toEqual({ stat: 'Combo Die', before: 'd6', after: 'd8' });
  });

  it('is null for options that change no single number', () => {
    expect(statChange('BOOST_TRAITS', sheet, SAME_TIER, 0, 1)).toBeNull();
  });
});

describe('unfinishableReason', () => {
  const character = (unmarked: number, experiences: number) => ({
    traits: Array.from({ length: 6 }, (_, i) => ({ name: `Trait ${i}`, marked: i >= unmarked })),
    experiences: Array.from({ length: experiences }, (_, id) => ({ id })),
  }) as unknown as CharacterSheetView;
  const traits = option('BOOST_TRAITS');
  const experiences = option('BOOST_EXPERIENCES');

  it.each<[number, number, string | null]>([
    [0, 0, 'Needs two unmarked traits. You have none.'],
    [1, 0, 'Needs two unmarked traits. You have one.'],
    [2, 0, null],
    [2, 1, 'Needs two more unmarked traits. You have none left.'],
    [3, 1, 'Needs two more unmarked traits. You have one left.'],
    [4, 1, null],
  ])('with %i unmarked traits and %i boosts chosen', (unmarked, chosen, expected) => {
    const choices = Array.from({ length: chosen }, (): AdvancementChoice => ({ type: 'BOOST_TRAITS' }));
    expect(unfinishableReason(traits, choices, character(unmarked, 2), SAME_TIER)).toBe(expected);
  });

  it('counts every trait when the new tier clears the marks, but not when entering tier 2', () => {
    expect(unfinishableReason(traits, [{ type: 'BOOST_TRAITS' }], character(0, 2), TIER_3)).toBeNull();
    expect(unfinishableReason(traits, [], character(0, 2), TIER_2)).toBe('Needs two unmarked traits. You have none.');
  });

  it.each<[number, typeof SAME_TIER, string | null]>([
    [0, SAME_TIER, 'Needs two Experiences. You have none.'],
    [1, SAME_TIER, 'Needs two Experiences. You have one.'],
    [2, SAME_TIER, null],
    [0, TIER_2, 'Needs two Experiences. You have one.'],
    [1, TIER_2, null],
  ])('with %i Experiences and %o', (count, options, expected) => {
    expect(unfinishableReason(experiences, [], character(6, count), options)).toBe(expected);
  });

  it('lets two boosts share the same Experiences', () => {
    expect(unfinishableReason(experiences, [{ type: 'BOOST_EXPERIENCES' }], character(6, 2), SAME_TIER)).toBeNull();
  });

  it('has nothing to say about other options', () => {
    expect(unfinishableReason(option('GAIN_HP'), [], character(0, 0), SAME_TIER)).toBeNull();
  });
});
