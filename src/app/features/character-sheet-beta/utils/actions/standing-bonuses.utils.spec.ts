import { describe, expect, it } from 'vitest';
import { FeatureActionResponse, StepModifierResponse } from '../../../../shared/models/feature-action-api.model';
import { ActionSheet, ActionSource } from '../../models/card-action.model';
import { applyModifiers } from '../../../character-sheet/utils/modifier-calculator.utils';
import { calculatedBonuses, fixedBonuses, rollBonuses } from './standing-bonuses.utils';
import { action, modify, saved, sheet, source } from './testing/action-fixtures';

const evasion: StepModifierResponse = { target: 'EVASION', operation: 'ADD', value: 2 };

function passive(modifier: StepModifierResponse, extra: Partial<FeatureActionResponse> = {}) {
  return action([modify(modifier)], { actionType: 'PASSIVE', ...extra });
}

const fixedOf = (only: FeatureActionResponse, card: Partial<ActionSource> = {}, stats: Partial<ActionSheet> = {}) =>
  fixedBonuses([source(only, card)], sheet(stats));

describe('fixedBonuses', () => {
  it('gives a passive bonus the card as its source', () => {
    expect(fixedOf(passive(evasion))).toEqual([
      { target: 'EVASION', operation: 'ADD', value: 2, sourceName: 'Lantern Wall' },
    ]);
  });

  it('counts a toggle only while it is on', () => {
    const toggle = passive(evasion, { actionType: 'TOGGLE' });

    expect(fixedOf(toggle)).toEqual([]);
    expect(fixedOf(toggle, { states: [saved({ active: true })] })).toHaveLength(1);
  });

  it.each([
    { name: 'advantage, which is not a number', only: passive({ ...evasion, target: 'ADVANTAGE' }) },
    { name: 'a one-time choice, which changes the sheet itself', only: passive(evasion, { actionType: 'ONE_TIME_CHOICE' }) },
    { name: 'a bonus for an ally', only: action([modify(evasion, { payer: 'ALLY' })], { actionType: 'PASSIVE' }) },
    {
      name: 'a bonus whose loadout condition is not met',
      only: passive(evasion, { synergyGate: { domainId: 2, domain: 'Ember', minCount: 4 } }),
    },
  ])('leaves out $name', ({ only }) => {
    expect(fixedOf(only)).toEqual([]);
  });

  it('applies a condition to the current sheet', () => {
    const only = passive({ ...evasion, condition: { stat: 'STRESS_UNMARKED', comparator: 'EQ', value: 0 } });

    expect(fixedOf(only, {}, { stressMarked: 5 })).toEqual([]);
    expect(fixedOf(only, {}, { stressMarked: 6 })).toHaveLength(1);
  });

  it.each([
    { stat: 'HOPE' as const, comparator: 'GTE' as const, value: 4, met: true },
    { stat: 'HOPE' as const, comparator: 'GT' as const, value: 4, met: false },
    { stat: 'HIT_POINTS_UNMARKED' as const, comparator: 'LTE' as const, value: 4, met: true },
    { stat: 'HIT_POINTS_UNMARKED' as const, comparator: 'LT' as const, value: 4, met: false },
    { stat: 'EQUIPPED_ARMOR' as const, comparator: 'NEQ' as const, value: 1, met: false },
  ])('checks $stat $comparator $value', ({ met, ...condition }) => {
    expect(fixedOf(passive({ ...evasion, condition }))).toHaveLength(met ? 1 : 0);
  });
});

describe('rollBonuses', () => {
  it('labels attack and damage bonuses with their card, and leaves out the rest', () => {
    const cards = [
      source(passive({ target: 'ATTACK_ROLL', operation: 'ADD', value: 2 }), { name: 'Keen Edge' }),
      source(passive({ target: 'DAMAGE_ROLL', operation: 'ADD', value: 10 }), { name: 'Bonfire' }),
      source(passive({ target: 'DAMAGE_ROLL', operation: 'ADD', valueSource: 'STRESS_MARKED' }), { name: 'Grit' }),
      source(passive(evasion)),
    ];

    expect(rollBonuses(cards, sheet())).toEqual({
      attackBonuses: [{ label: 'Keen Edge', value: 2 }],
      damageBonuses: [{ label: 'Bonfire', value: 10 }, { label: 'Grit', value: 2 }],
    });
  });
});

describe('calculatedBonuses', () => {
  const valueOf = (valueSource: StepModifierResponse['valueSource'], stats: Partial<ActionSheet> = {}) =>
    calculatedBonuses([source(passive({ target: 'EVASION', operation: 'ADD', valueSource }))], sheet(stats))
      .map(bonus => bonus.value);
  const withAgility = (AGILITY: number) => ({ traits: { ...sheet().traits, AGILITY } });

  it.each([
    { agility: 3, value: 2 },
    { agility: 4, value: 2 },
    { agility: -2, value: 0 },
  ])('gives $value for half of $agility Agility', ({ agility, value }) => {
    expect(valueOf('HALF_AGILITY', withAgility(agility))).toEqual([value]);
  });

  it.each([
    { valueSource: 'SPELLCAST_TRAIT' as const, value: 3 },
    { valueSource: 'PROFICIENCY' as const, value: 2 },
    { valueSource: 'STRESS_MARKED' as const, value: 2 },
  ])('reads $valueSource from the sheet', ({ valueSource, value }) => {
    expect(valueOf(valueSource)).toEqual([value]);
  });

  it('sets a trait to exactly the number, without counting other bonuses twice', () => {
    const equal = passive({ target: 'PRESENCE', operation: 'SET', valueSource: 'SPELLCAST_TRAIT' });
    const raised = passive({ target: 'PRESENCE', operation: 'ADD', value: 2 });
    const cards = [source([equal, raised])];
    // A printed Presence of 1 and Spellcast trait of 4, both already raised by 2.
    const current = sheet({ traits: { ...sheet().traits, PRESENCE: 3 }, spellcastTrait: 6 });

    const bonuses = [...fixedBonuses(cards, current), ...calculatedBonuses(cards, current)];

    expect(applyModifiers(1, bonuses, 'PRESENCE').modified).toBe(6);
  });

  it('gives nothing when the character has no Spellcast trait', () => {
    expect(valueOf('SPELLCAST_TRAIT', { spellcastTrait: null })).toEqual([]);
  });

  it('keeps fixed and calculated bonuses apart', () => {
    expect(calculatedBonuses([source(passive(evasion))], sheet())).toEqual([]);
    expect(fixedOf(passive({ target: 'EVASION', operation: 'ADD', valueSource: 'PROFICIENCY' }))).toEqual([]);
  });
});
