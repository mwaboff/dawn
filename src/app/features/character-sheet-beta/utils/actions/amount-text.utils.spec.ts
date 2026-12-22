import { describe, expect, it } from 'vitest';
import { modifierPerDie, readAmountText } from './amount-text.utils';

describe('readAmountText', () => {
  it.each([
    { text: 'any number of Hope', meaning: { kind: 'any' } },
    { text: 'any number of their marked Stress', meaning: { kind: 'any' } },
    { text: 'tokens equal to the number of Hit Points you marked', meaning: { kind: 'any' } },
    { text: 'one for every lantern you can see', meaning: { kind: 'any' } },
    { text: 'up to 3', meaning: { kind: 'any', limit: 3 } },
    { text: '2 or more Stress', meaning: { kind: 'any', least: 2 } },
    { text: 'equal to your Spellcast trait', meaning: { kind: 'trait', trait: 'SPELLCAST', upTo: false } },
    { text: 'up to your Spellcast trait', meaning: { kind: 'trait', trait: 'SPELLCAST', upTo: true } },
    { text: 'equal to your Agility (minimum 1)', meaning: { kind: 'trait', trait: 'AGILITY', upTo: false, least: 1 } },
    {
      text: 'a number of tokens equal to the number of Ember domain cards you hold',
      meaning: { kind: 'domainCards', domain: 'Ember' },
    },
    { text: 'one for each Fear the GM has', meaning: { kind: 'fear' } },
    { text: 'a d8 for each token spent', meaning: { kind: 'spent' } },
    { text: 'd8s equal to the tokens you spent', meaning: { kind: 'spent' } },
    { text: 'the Stress marked', meaning: { kind: 'spent' } },
    { text: 'an equal number of d8s', meaning: { kind: 'spent' } },
    { text: 'that many d6s', meaning: { kind: 'spent' } },
    { text: 'that number of d6s', meaning: { kind: 'spent' } },
    { text: 'that much Hope', meaning: { kind: 'any' } },
    { text: 'equal to the result', meaning: { kind: 'rollTotal' } },
    { text: 'the dice on this card', meaning: { kind: 'cardTokens' } },
    { text: '1d4', meaning: { kind: 'dice', dice: { type: 'd4', count: 1 } } },
    { text: '2D6', meaning: { kind: 'dice', dice: { type: 'd6', count: 2 } } },
  ])('reads "$text"', ({ text, meaning }) => {
    expect(readAmountText(text)).toEqual(meaning);
  });
});

describe('modifierPerDie', () => {
  it.each([
    { text: '2 x the number of Stress marked', perDie: 2 },
    { text: 'something else', perDie: 0 },
    { text: '', perDie: 0 },
  ])('reads "$text" as $perDie', ({ text, perDie }) => {
    expect(modifierPerDie(text)).toBe(perDie);
  });
});
