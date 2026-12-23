import { describe, expect, it } from 'vitest';
import { AdversaryData } from '../adversary-card/adversary-card.model';
import { BestiaryMatch, BestiarySort, NO_FILTERS, PointsLeftWith } from './bestiary.model';
import { describeFilters, filterEntries, sortEntries, toBestiaryEntries } from './bestiary.utils';

const ADVERSARIES: AdversaryData[] = [
  { id: 1, name: 'Dire Wolf', tier: 1, adversaryType: 'SKULK', difficulty: 12, hitPointMax: 4, stressMax: 3, attackRange: 'MELEE' },
  { id: 2, name: 'Wolf Lord', tier: 2, adversaryType: 'LEADER', difficulty: 15, hitPointMax: 6, stressMax: 5, attackRange: 'FAR' },
  { id: 3, name: 'Bandit', tier: 1, adversaryType: 'MINION', difficulty: 10, hitPointMax: 1, stressMax: 1, attackRange: 'MELEE' },
  { id: 4, name: 'Ancient Tree', tier: 3, adversaryType: 'SOLO', difficulty: 15 },
];
const entries = toBestiaryEntries(ADVERSARIES, 4);
const names = (list: readonly BestiaryMatch[]) => list.map(({ adversary }) => adversary.name);

describe('toBestiaryEntries', () => {
  it('adds a Minion as a group the size of the party, for 1 point', () => {
    expect(entries.map(({ count, points }) => [count, points])).toEqual([[1, 2], [1, 3], [4, 1], [1, 5]]);
  });

  it('leaves out an adversary the user cannot see', () => {
    expect(toBestiaryEntries([{ id: 9, name: 'Restricted', restricted: true }], 4)).toEqual([]);
  });
});

describe('filterEntries', () => {
  const found = (filters: Partial<typeof NO_FILTERS>, pointsLeftWith?: PointsLeftWith) =>
    names(filterEntries(entries, { ...NO_FILTERS, ...filters }, pointsLeftWith));

  it('shows everything without filters', () => expect(found({})).toHaveLength(4));
  it('finds every word anywhere in the name, in any case', () => {
    expect(found({ search: ' WOLF ' })).toEqual(['Dire Wolf', 'Wolf Lord']);
    expect(found({ search: 'lord wol' })).toEqual(['Wolf Lord']);
  });
  it('takes any of the chosen tiers and types', () => {
    expect(found({ tiers: [1, 3] })).toEqual(['Dire Wolf', 'Bandit', 'Ancient Tree']);
    expect(found({ types: ['SOLO', 'LEADER'] })).toEqual(['Wolf Lord', 'Ancient Tree']);
  });
  it('applies all filters together', () => {
    expect(found({ search: 'wolf', tiers: [1, 2], types: ['LEADER', 'SKULK'], range: 'FAR' })).toEqual(['Wolf Lord']);
  });
  it('shows what fits the points left, and ignores that without a budget', () => {
    expect(found({ affordable: true }, ({ points }) => 2 - points)).toEqual(['Dire Wolf', 'Bandit']);
    expect(found({ affordable: true }, () => -1)).toEqual([]);
    expect(found({ affordable: true })).toHaveLength(4);
  });
});

describe('searching', () => {
  const animals = toBestiaryEntries([
    { id: 1, name: 'Ant', adversaryType: 'SKULK', hitPointMax: 1, description: 'Hunts wolves.' },
    { id: 2, name: 'Bat', adversaryType: 'SKULK', hitPointMax: 3, weaponName: 'Wolf fang' },
    { id: 3, name: 'Wolf', adversaryType: 'SKULK', hitPointMax: 2 },
  ], 4);
  const search = (sort: BestiarySort) =>
    filterEntries(sortEntries(animals, sort), { ...NO_FILTERS, search: 'wol' }, undefined, sort.by);

  it('puts names first, then short facts, then texts', () => {
    expect(search({ by: 'name', descending: false }).map(({ adversary, foundIn }) => [adversary.name, foundIn]))
      .toEqual([['Wolf', undefined], ['Bat', 'Wolf fang'], ['Ant', 'Hunts wolves.']]);
  });
  it('keeps the order of a number, wherever the words are found', () => {
    expect(names(search({ by: 'hitPointMax', descending: false }))).toEqual(['Ant', 'Wolf', 'Bat']);
    expect(names(search({ by: 'hitPointMax', descending: true }))).toEqual(['Bat', 'Wolf', 'Ant']);
  });
});

describe('sortEntries', () => {
  const sorted = (by: BestiarySort['by'], descending: boolean) => names(sortEntries(entries, { by, descending }));

  it('sorts by name in both directions', () => {
    expect(sorted('name', false)).toEqual(['Ancient Tree', 'Bandit', 'Dire Wolf', 'Wolf Lord']);
    expect(sorted('name', true)).toEqual(['Wolf Lord', 'Dire Wolf', 'Bandit', 'Ancient Tree']);
  });
  it('sorts equal numbers by name', () => {
    expect(sorted('difficulty', true)).toEqual(['Ancient Tree', 'Wolf Lord', 'Dire Wolf', 'Bandit']);
    expect(sorted('difficulty', false)).toEqual(['Bandit', 'Dire Wolf', 'Ancient Tree', 'Wolf Lord']);
    expect(sorted('points', true)).toEqual(['Ancient Tree', 'Wolf Lord', 'Dire Wolf', 'Bandit']);
  });
  it('keeps missing numbers last in both directions', () => {
    expect(sorted('hitPointMax', true)).toEqual(['Wolf Lord', 'Dire Wolf', 'Bandit', 'Ancient Tree']);
    expect(sorted('hitPointMax', false)).toEqual(['Bandit', 'Dire Wolf', 'Wolf Lord', 'Ancient Tree']);
  });
});

describe('describeFilters', () => {
  it('is empty without filters', () => expect(describeFilters({ ...NO_FILTERS, search: ' ' })).toBe(''));
  it('names every active filter', () => {
    const filters = { search: 'wolf ', tiers: [1, 2], types: ['LEADER', 'SOLO'] as const, range: 'VERY_FAR' as const, affordable: true };
    expect(describeFilters(filters)).toBe('tier 1 or 2, Leader or Solo, Very Far range, fits what is left, “wolf”');
  });
});
