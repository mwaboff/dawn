import { describe, expect, it } from 'vitest';

import { buildMinions, buildRunAdversary, buildStatBlock } from '../../testing/build-fight';
import { nameInFight } from './adversary-names';
import { rosterOf } from './roster';

describe('rosterOf', () => {
  it('has a row for each adversary, in the order of the encounter, and numbers copies', () => {
    const rows = rosterOf([
      buildRunAdversary({ id: 3, displayOrder: 2 }),
      buildRunAdversary({ id: 1, displayOrder: 0 }),
      buildRunAdversary({ id: 2, displayOrder: 1, label: 'Old Bram' }),
    ]);

    expect(rows.map(({ id, name }) => [id, name])).toEqual([[1, 'Marsh Warden 1'], [2, 'Old Bram'], [3, 'Marsh Warden 2']]);
  });

  it('keeps the place of one that is defeated', () => {
    const rows = rosterOf([buildRunAdversary({ id: 1, isDefeated: true }), buildRunAdversary({ id: 2, displayOrder: 1 })]);

    expect(rows.map(({ id, isDefeated }) => [id, isDefeated])).toEqual([[1, true], [2, false]]);
  });

  it('puts the Minions of a kind in one row, but not those with another tier or name', () => {
    const [first, second, third, fourth] = buildMinions(1, 2, 3, 4);
    const rows = rosterOf([{ ...first, isDefeated: true }, second, { ...third, tierOverride: 2 }, { ...fourth, label: 'The Runt' }]);

    expect(rows.map(({ creatures }) => creatures.map(({ id }) => id))).toEqual([[1, 2], [3], [4]]);
    expect(rows[0]).toMatchObject({ isMinions: true, defeatedCount: 1, isDefeated: false });
  });

  it('shows the numbers of the tier an adversary was changed to', () => {
    const [{ numbers }] = rosterOf([buildRunAdversary({ tierOverride: 3 })]);

    expect(numbers).toMatchObject({ tier: 3, tierBefore: 1, difficulty: 17, majorThreshold: 20, severeThreshold: 32 });
  });

  it.each([
    { taken: 0, feature: 'Relentless (2)', acted: '' },
    { taken: 1, feature: 'Relentless (2)', acted: 'Acted 1 of 2' },
    { taken: 3, feature: 'Relentless (2)', acted: 'Acted 3 of 2' },
    { taken: 1, feature: 'Relentless (X)', acted: 'Acted' },
    { taken: 2, feature: 'Slippery', acted: 'Acted 2 times' },
  ])('says "$acted" after $taken spotlights with $feature', ({ taken, feature, acted }) => {
    const [row] = rosterOf([buildRunAdversary({ spotlightsTaken: taken, adversary: buildStatBlock({ features: [{ name: feature }] }) })]);

    expect(row.acted).toBe(acted);
  });

  it('has the conditions that change rolls first, each once', () => {
    const [row] = rosterOf([buildRunAdversary({ conditions: ['Soaked', 'Hidden', 'Vulnerable'].map((name, id) => ({ id, name })), stressMarked: 2 })]);

    expect(row).toMatchObject({ conditions: ['Vulnerable', 'Hidden', 'Soaked'], hasFullStress: true });
  });

  it('is Vulnerable with full Stress, but not a row of Minions for one of them, nor an adversary without Stress', () => {
    const [first, second] = buildMinions(2, 3);
    const rows = rosterOf([buildRunAdversary({ stressMarked: 2 }), buildRunAdversary({ id: 9, stressMax: 0 }), { ...first, stressMarked: 1 }, second]);

    expect(rows.map(({ conditions }) => conditions)).toEqual([['Vulnerable'], [], []]);
  });

  it('counts the spotlights and conditions of all Minions of a kind together', () => {
    const [first, second] = buildMinions(1, 2);
    const [row] = rosterOf([{ ...first, spotlightsTaken: 1 }, { ...second, spotlightsTaken: 1, conditions: [{ id: 1, name: 'Hidden' }] }]);

    expect(row).toMatchObject({ acted: 'Acted 2 times', conditions: ['Hidden'] });
  });

  it('has no numbers for a stat block the GM may not see', () => {
    const [row] = rosterOf([buildRunAdversary({ adversary: buildStatBlock({ restricted: true }) })]);

    expect(row.numbers).toBeUndefined();
  });
});

describe('nameInFight', () => {
  it('tells copies apart, and the Minions of a kind', () => {
    const adversaries = [buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 }), ...buildMinions(3, 4)];

    expect([1, 2, 3, 4].map(id => nameInFight(adversaries, id)))
      .toEqual(['Marsh Warden 1', 'Marsh Warden 2', 'Reed Imp #1', 'Reed Imp #2']);
  });
});
