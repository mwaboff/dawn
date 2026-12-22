import { describe, expect, it } from 'vitest';
import { amountWording, newValuesText, tokensLabel } from './action-text.utils';
import { action, damage, gain, source, spend } from './testing/action-fixtures';

describe('newValuesText', () => {
  it('lists the new values in the words of the sheet', () => {
    const update = {
      hopeMarked: 3,
      stressMarked: 2,
      hitPointMarked: 4,
      armorMarked: 1,
      cardTokens: [{ cardId: 7, tokens: 1 }],
    };

    expect(newValuesText(update)).toBe('3 Hope, 2 Stress marked, 4 HP marked, 1 Armor marked, 1 token');
  });

  it('is empty when no number changes', () => {
    expect(newValuesText({ featureActionStates: [{ cardId: 7, actionId: 41, active: true }] })).toBe('');
  });
});

describe('amountWording', () => {
  it.each([
    { step: spend('HOPE', 'any number of Hope'), wording: 'any number of Hope' },
    { step: damage({ diceType: 'D6', diceCountExpression: 'the Hope spent' }), wording: 'the Hope spent' },
    { step: spend('HOPE', 1), wording: '' },
  ])('is "$wording"', ({ step, wording }) => {
    expect(amountWording([step])).toBe(wording);
  });
});

describe('tokensLabel', () => {
  it.each([
    { step: gain('TOKEN'), label: 'Tokens' },
    { step: gain('COUNTDOWN_TICK', 8), label: 'Countdown' },
  ])('is $label', ({ step, label }) => {
    expect(tokensLabel(source(action([step])))).toBe(label);
  });
});
