import { describe, expect, it } from 'vitest';
import { AdvancementChoice, AdvancementType, AvailableAdvancement } from '../models/level-up-api.model';
import { areAdvancementsComplete, canAddAdvancement, isChoiceConfigured, slotsUsed } from './advancement-selection.utils';

function option(type: AdvancementType, overrides: Partial<AvailableAdvancement> = {}): AvailableAdvancement {
  return {
    type, description: '', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 2,
    mutuallyExclusiveWith: [], unavailableReason: null, ...overrides,
  };
}

const AVAILABLE = [
  option('GAIN_HP'),
  option('BOOST_EVASION', { remaining: 1 }),
  option('BOOST_TRAITS'),
  option('UPGRADE_SUBCLASS', { mutuallyExclusiveWith: ['MULTICLASS'] }),
  option('BOOST_PROFICIENCY', { cost: 2 }),
  option('MULTICLASS', { cost: 2, remaining: 1, mutuallyExclusiveWith: ['UPGRADE_SUBCLASS'] }),
];
const byType = (type: AdvancementType) => AVAILABLE.find(a => a.type === type)!;

describe('slotsUsed', () => {
  it('counts a two-slot option as two', () => {
    expect(slotsUsed([{ type: 'BOOST_PROFICIENCY' }], AVAILABLE)).toBe(2);
  });
});

describe('canAddAdvancement', () => {
  it('refuses a two-slot option once a slot is used', () => {
    expect(canAddAdvancement(byType('BOOST_PROFICIENCY'), [{ type: 'GAIN_HP' }], AVAILABLE)).toBe(false);
  });

  it('refuses a second two-slot option even with uses remaining', () => {
    expect(canAddAdvancement(byType('BOOST_PROFICIENCY'), [{ type: 'BOOST_PROFICIENCY' }], AVAILABLE)).toBe(false);
  });

  it('refuses more picks than remain', () => {
    expect(canAddAdvancement(byType('BOOST_EVASION'), [{ type: 'BOOST_EVASION' }], AVAILABLE)).toBe(false);
  });

  it('refuses an option exclusive with one already chosen', () => {
    const exclusive = option('GAIN_STRESS', { mutuallyExclusiveWith: ['GAIN_HP', 'BOOST_TRAITS'] });
    expect(canAddAdvancement(exclusive, [{ type: 'GAIN_HP' }], AVAILABLE)).toBe(false);
  });

  it('allows a second subclass upgrade when two remain', () => {
    expect(canAddAdvancement(byType('UPGRADE_SUBCLASS'), [{ type: 'UPGRADE_SUBCLASS' }], AVAILABLE)).toBe(true);
  });
});

describe('isChoiceConfigured', () => {
  it.each<[AdvancementChoice, boolean]>([
    [{ type: 'GAIN_HP' }, true],
    [{ type: 'BOOST_TRAITS' }, false],
    [{ type: 'BOOST_TRAITS', traits: ['AGILITY'] }, false],
    [{ type: 'BOOST_TRAITS', traits: ['AGILITY', 'AGILITY'] }, false],
    [{ type: 'BOOST_TRAITS', traits: ['AGILITY', 'FINESSE'] }, true],
    [{ type: 'BOOST_EXPERIENCES', experienceIds: [1] }, false],
    [{ type: 'BOOST_EXPERIENCES', experienceIds: [1, 1] }, false],
    [{ type: 'BOOST_EXPERIENCES', experienceIds: [1, 2] }, true],
    [{ type: 'BOOST_EXPERIENCES', experienceIds: [1], boostNewExperience: true }, true],
    [{ type: 'UPGRADE_SUBCLASS' }, false],
    [{ type: 'UPGRADE_SUBCLASS', subclassCardId: 5 }, true],
    [{ type: 'MULTICLASS', subclassCardId: 5 }, false],
    [{ type: 'MULTICLASS', subclassCardId: 5, multiclassDomainId: 3 }, true],
  ])('%o -> %s', (choice, expected) => {
    expect(isChoiceConfigured(choice)).toBe(expected);
  });
});

describe('areAdvancementsComplete', () => {
  it.each<[string, AdvancementChoice[], boolean]>([
    ['nothing', [], false],
    ['one one-slot option', [{ type: 'GAIN_HP' }], false],
    ['two one-slot options', [{ type: 'GAIN_HP' }, { type: 'GAIN_HP' }], true],
    ['one two-slot option', [{ type: 'BOOST_PROFICIENCY' }], true],
    ['a two-slot option plus another', [{ type: 'BOOST_PROFICIENCY' }, { type: 'GAIN_HP' }], false],
    ['an option that is not offered', [{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }], false],
    ['an option past its remaining uses', [{ type: 'BOOST_EVASION' }, { type: 'BOOST_EVASION' }], false],
    ['the same trait in two boosts', [
      { type: 'BOOST_TRAITS', traits: ['AGILITY', 'FINESSE'] },
      { type: 'BOOST_TRAITS', traits: ['AGILITY', 'STRENGTH'] },
    ], false],
    ['two different subclass upgrades', [
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 1 },
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 2 },
    ], true],
    ['the same subclass upgrade twice', [
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 1 },
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 1 },
    ], false],
  ])('%s', (_, choices, expected) => {
    expect(areAdvancementsComplete(choices, AVAILABLE)).toBe(expected);
  });
});
