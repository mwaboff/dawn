import { AdversaryData } from '../adversary-card/adversary-card.model';
import { AdversaryTypeKey, spentPoints } from '../../utils/battle-points.utils';
import { titleCase } from '../../utils/text.utils';
import { matchSearch, searchFields } from './bestiary-search.utils';
import { BestiaryEntry, BestiaryFilters, BestiaryMatch, BestiarySort, PointsLeftWith } from './bestiary.model';

/** Leaves out adversaries whose book the user can't see: they have no name or numbers to choose by. */
export function toBestiaryEntries(adversaries: readonly AdversaryData[], partySize: number): BestiaryEntry[] {
  return adversaries.filter(adversary => !adversary.restricted).map(adversary => {
    const type = adversary.adversaryType as AdversaryTypeKey;
    const count = type === 'MINION' ? Math.max(partySize, 1) : 1;
    return { adversary, type, count, points: pointsFor(type, count), fields: searchFields(adversary) };
  });
}

/** What one press of "Add" costs. A group of Minions the size of the party costs 1. */
export function pointsFor(type: AdversaryTypeKey, count = 1): number {
  return spentPoints(Array.from({ length: count }, () => ({ adversaryType: type })), count);
}

export function filterEntries(
  entries: readonly BestiaryEntry[],
  { search, tiers, types, range, affordable }: BestiaryFilters,
  pointsLeftWith?: PointsLeftWith,
  sortedBy: BestiarySort['by'] = 'name',
): BestiaryMatch[] {
  const filtered = entries.filter(entry =>
    (!tiers.length || tiers.includes(entry.adversary.tier!)) &&
    (!types.length || types.includes(entry.type)) &&
    (!range || entry.adversary.attackRange === range) &&
    (!affordable || !pointsLeftWith || pointsLeftWith(entry) >= 0),
  );
  return searchEntries(filtered, search, sortedBy);
}

/**
 * In a list sorted by name, matches in the name come first, then those in a short fact, then those in a text.
 * A list sorted by a number keeps its order.
 */
function searchEntries(entries: BestiaryEntry[], search: string, sortedBy: BestiarySort['by']): BestiaryMatch[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;

  const groups: BestiaryMatch[][] = [[], [], []];
  for (const entry of entries) {
    const match = matchSearch(entry.fields, words);
    if (!match) continue;
    const group = sortedBy === 'name' ? match.rank : 0;
    groups[group].push(match.foundIn ? { ...entry, foundIn: match.foundIn } : entry);
  }
  return groups.flat();
}

/** Equal numbers are sorted by name, and missing ones come last in both directions. */
export function sortEntries(entries: readonly BestiaryEntry[], { by, descending }: BestiarySort): BestiaryEntry[] {
  const direction = descending ? -1 : 1;
  const byName = (a: BestiaryEntry, b: BestiaryEntry) => a.adversary.name.localeCompare(b.adversary.name);
  if (by === 'name') return [...entries].sort((a, b) => direction * byName(a, b));

  const value = (entry: BestiaryEntry) => (by === 'points' ? entry.points : entry.adversary[by]) ?? direction * Infinity;
  return [...entries].sort((a, b) => {
    const [first, second] = [value(a), value(b)];
    return first === second ? byName(a, b) : direction * (first - second);
  });
}

/** The active filters in words, such as "tier 1 or 2, Leader, Far range". Empty when there are none. */
export function describeFilters({ search, tiers, types, range, affordable }: BestiaryFilters): string {
  return [
    tiers.length && `tier ${tiers.join(' or ')}`,
    types.length && types.map(titleCase).join(' or '),
    range && `${titleCase(range)} range`,
    affordable && 'fits what is left',
    search.trim() && `“${search.trim()}”`,
  ].filter(Boolean).join(', ');
}

export function pointsLabel(points: number): string {
  return `${points} ${points === 1 ? 'point' : 'points'}`;
}
