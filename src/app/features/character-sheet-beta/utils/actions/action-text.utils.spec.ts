import { describe, expect, it } from 'vitest';
import { amountWording, tokensLabel, trackChanges } from './action-text.utils';
import { action, damage, gain, sheet, source, spend } from './testing/action-fixtures';

describe('trackChanges', () => {
  // 4 of 6 Hope, 2 of 6 Stress, 3 of 7 HP and 1 of 4 Armor.
  it.each([
    { update: { hopeMarked: 3 }, did: 'Spent 1 Hope', now: '3 left' },
    { update: { hopeMarked: 6 }, did: 'Gained 2 Hope', now: 'You have 6' },
    { update: { stressMarked: 3 }, did: 'Marked 1 Stress', now: '3 of 6 marked' },
    { update: { stressMarked: 0 }, did: 'Cleared 2 Stress', now: '0 of 6 marked' },
    { update: { hitPointMarked: 1 }, did: 'Cleared 2 HP', now: '1 of 7 marked' },
    { update: { armorMarked: 2 }, did: 'Marked 1 Armor', now: '2 of 4 marked' },
  ])('says "$did. $now."', ({ update, did, now }) => {
    expect(trackChanges(sheet(), update)).toEqual([{ did, now }]);
  });

  it('lists every track that changed', () => {
    expect(trackChanges(sheet({ stressMarked: 5 }), { stressMarked: 6, hitPointMarked: 4 }).map(({ did }) => did))
      .toEqual(['Marked 1 Stress', 'Marked 1 HP']);
  });

  it('leaves out what the card itself shows', () => {
    const update = {
      cardTokens: [{ cardId: 7, tokens: 2 }],
      featureActionStates: [{ cardId: 7, actionId: 41, active: true }],
    };

    expect(trackChanges(sheet(), update)).toEqual([]);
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
