import { describe, expect, it } from 'vitest';
import { FeatureActionStepResponse } from '../../../../shared/models/feature-action-api.model';
import { ActionSheet, ActionSource } from '../../models/card-action.model';
import { amountQuestion } from './amount-question.utils';
import { action, clear, damage, gain, sheet, source, spend } from './testing/action-fixtures';

const ask = (
  steps: FeatureActionStepResponse[],
  sheetExtra: Partial<ActionSheet> = {},
  sourceExtra: Partial<ActionSource> = {},
) => amountQuestion(steps, source(action(steps), sourceExtra), sheet(sheetExtra));

const dice = (diceCountExpression: string, extra = {}) =>
  damage({ diceType: 'D8', diceCountExpression, ...extra });

describe('amountQuestion', () => {
  it.each([
    { step: spend('HOPE', 'any number of Hope'), max: 4, suggested: 1, available: 'You have 4 Hope' },
    { step: spend('HOPE', 'up to 3'), max: 3, suggested: 1, available: 'You have 4 Hope' },
    { step: spend('STRESS', 'any number of Stress'), max: 4, suggested: 1, available: 'You have 4 free Stress' },
    { step: spend('ARMOR_SLOT', 'any number'), max: 3, suggested: 1, available: 'You have 3 free Armor' },
    { step: spend('TOKEN', 'any number of tokens'), max: 2, suggested: 1, available: 'You have 2 tokens on this card' },
    { step: clear('HIT_POINT', 'the HP the target marked'), max: 3, suggested: 1, available: 'You have 3 marked HP' },
    { step: gain('TOKEN', 'the HP you marked'), max: 12, suggested: 1, available: 'You have 2 tokens on this card' },
    { step: gain('TOKEN', 'equal to your Presence'), max: 12, suggested: 2, available: 'Your Presence is 2' },
    {
      step: gain('TOKEN', 'the number of Ember domain cards you hold'),
      max: 12,
      suggested: 3,
      available: 'You have 3 Ember cards',
    },
    {
      step: gain('TOKEN', 'up to your Spellcast trait'),
      max: 1,
      suggested: 1,
      available: 'Your Spellcast trait is 3',
    },
    { step: dice('your Spellcast trait'), max: 12, suggested: 3, available: 'Your Spellcast trait is 3' },
    { step: dice('each Fear the GM has'), max: 12, suggested: 1, available: 'Enter the amount of Fear' },
    { step: dice('the Stress marked'), max: 12, suggested: 1, available: 'Enter the number you chose' },
  ])('offers 1 to $max, starting at $suggested: $available', ({ step, max, suggested, available }) => {
    expect(ask([step], {}, { tokens: 2 })).toMatchObject({ min: 1, max, suggested, available });
  });

  it('starts at the least the card allows', () => {
    expect(ask([spend('STRESS', '2 or more Stress')])).toMatchObject({ min: 2, max: 4, suggested: 2 });
    expect(ask([spend('STRESS', '2 or more Stress')], { stressMarked: 5 })).toBeNull();
  });

  it('offers the number just chosen again where the text refers to it', () => {
    expect(ask([dice('the Stress marked')], {}, { lastAmount: 3 }))
      .toMatchObject({ suggested: 3, available: 'You just chose 3' });
  });

  it('asks nothing when the trait is 0 or lower, because it gives nothing', () => {
    expect(ask([dice('equal to your Knowledge')])).toBeNull();
    expect(ask([gain('TOKEN', 'equal to your Finesse')])).toBeNull();
  });

  it('suggests the printed minimum when the trait is lower', () => {
    expect(ask([gain('TOKEN', 'equal to your Knowledge (minimum 1)')]))
      .toMatchObject({ min: 1, suggested: 1, available: 'Your Knowledge is -1' });
  });

  it('suggests 1 when the trait is unknown', () => {
    expect(ask([dice('your Spellcast trait')], { spellcastTrait: null }))
      .toMatchObject({ suggested: 1, available: 'Enter your Spellcast trait' });
  });

  it.each([
    { name: 'the amount is printed', step: spend('HOPE', 2) },
    { name: 'a roll decides it', step: clear('STRESS', '1d4') },
    { name: 'the card decides it', step: dice('the dice on this card') },
    { name: 'the dice use Proficiency', step: damage({ diceType: 'D8' }) },
  ])('asks nothing when $name', ({ step }) => {
    expect(ask([step])).toBeNull();
  });

  it('asks nothing when there is nothing to choose from', () => {
    expect(ask([spend('HOPE', 'any number of Hope')], { hopeMarked: 0 })).toBeNull();
  });

  it.each([
    { steps: [spend('HOPE', 'any number of Hope'), dice('the Hope spent')], label: 'Spend 3 Hope and roll 3d8' },
    { steps: [spend('STRESS', 'any number'), gain('HOPE', 'each Stress marked')], label: 'Mark 3 Stress and gain 3 Hope' },
    { steps: [gain('TOKEN', 'equal to your Presence')], label: 'Place 3 tokens' },
    {
      steps: [dice('the Stress marked', { modifierExpression: '2 x the number of Stress marked' })],
      label: 'Roll 3d8+6',
    },
  ])('says "$label" on the main button', ({ steps, label }) => {
    expect(ask(steps)?.confirmLabel(3)).toBe(label);
  });
});
