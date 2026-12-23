import { describe, expect, it } from 'vitest';
import { AdversaryData } from '../adversary-card/adversary-card.model';
import { NO_FILTERS } from './bestiary.model';
import { describeFilters, filterEntries, sortEntries, toBestiaryEntries } from './bestiary.utils';

const ADVERSARIES: AdversaryData[] = [
  { id: 1, name: 'Dire Wolf', tier: 1, adversaryType: 'SKULK', difficulty: 12, hitPointMax: 4, stressMax: 3, attackRange: 'MELEE' },
  { id: 2, name: 'Wolf Lord', tier: 2, adversaryType: 'LEADER', difficulty: 15, hitPointMax: 6, stressMax: 5, attackRange: 'FAR' },
  { id: 3, name: 'Bandit', tier: 1, adversaryType: 'MINION', difficulty: 10, hitPointMax: 1, stressMax: 1, attackRange: 'MELEE' },
  { id: 4, name: 'Ancient Tree', tier: 3, adversaryType: 'SOLO', difficulty: 15 },
];
const entries = toBestiaryEntries(ADVERSARIES, 4);
const names = (list: typeof entries) => list.map(({ adversary }) => adversary.name);

describe('toBestiaryEntries', () => {
  it('adds a Minion as a group the size of the party, for 1 point', () => {
    expect(entries.map(({ count, points }) => [count, points])).toEqual([[1, 2], [1, 3], [4, 1], [1, 5]]);
  });

  it('leaves out an adversary the user cannot see', () => {
    expect(toBestiaryEntries([{ id: 9, name: 'Restricted', restricted: true }], 4)).toEqual([]);
  });
});

describe('filterEntries', () => {
  const found = (filters: Partial<typeof NO_FILTERS>, pointsLeft?: number) =>
    names(filterEntries(entries, { ...NO_FILTERS, ...filters }, pointsLeft));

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
  it('shows what the points left can pay for, and ignores that without a budget', () => {
    expect(found({ affordable: true }, 2)).toEqual(['Dire Wolf', 'Bandit']);
    expect(found({ affordable: true }, -1)).toEqual([]);
    expect(found({ affordable: true })).toHaveLength(4);
  });
});

describe('sortEntries', () => {
  it('sorts by name', () => {
    expect(names(sortEntries(entries, 'name'))).toEqual(['Ancient Tree', 'Bandit', 'Dire Wolf', 'Wolf Lord']);
  });
  it('sorts numbers from high to low, then by name, with missing ones last', () => {
    expect(names(sortEntries(entries, 'difficulty'))).toEqual(['Ancient Tree', 'Wolf Lord', 'Dire Wolf', 'Bandit']);
    expect(names(sortEntries(entries, 'hitPointMax'))).toEqual(['Wolf Lord', 'Dire Wolf', 'Bandit', 'Ancient Tree']);
    expect(names(sortEntries(entries, 'points'))).toEqual(['Ancient Tree', 'Wolf Lord', 'Dire Wolf', 'Bandit']);
  });
});

describe('describeFilters', () => {
  it('is empty without filters', () => expect(describeFilters({ ...NO_FILTERS, search: ' ' }, 5)).toBe(''));
  it('names every active filter', () => {
    const filters = { search: 'wolf ', tiers: [1, 2], types: ['LEADER', 'SOLO'] as const, range: 'VERY_FAR' as const, affordable: true };
    expect(describeFilters(filters, 1)).toBe('tier 1 or 2, Leader or Solo, Very Far range, 1 point or less, “wolf”');
  });
  it('says when nothing is left to spend', () => {
    expect(describeFilters({ ...NO_FILTERS, affordable: true }, -2)).toBe('no points left');
  });
});
