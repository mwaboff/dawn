import { AdversaryData } from '../adversary-card/adversary-card.model';
import { AdversaryTypeKey, spentPoints } from '../../utils/battle-points.utils';
import { titleCase } from '../../utils/text.utils';
import { BestiaryEntry, BestiaryFilters, BestiarySort } from './bestiary.model';

/** Leaves out adversaries whose book the user can't see: they have no name or numbers to choose by. */
export function toBestiaryEntries(adversaries: readonly AdversaryData[], partySize: number): BestiaryEntry[] {
  return adversaries.filter(adversary => !adversary.restricted).map(adversary => {
    const type = adversary.adversaryType as AdversaryTypeKey;
    const count = type === 'MINION' ? Math.max(partySize, 1) : 1;
    return { adversary, type, count, points: pointsFor(type, count) };
  });
}

/** What one press of "Add" costs. A group of Minions the size of the party costs 1. */
export function pointsFor(type: AdversaryTypeKey, count = 1): number {
  return spentPoints(Array.from({ length: count }, () => ({ adversaryType: type })), count);
}

export function filterEntries(
  entries: readonly BestiaryEntry[],
  { search, tiers, types, range, affordable }: BestiaryFilters,
  pointsLeft: number | undefined,
): BestiaryEntry[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(({ adversary, type, points }) =>
    (!tiers.length || tiers.includes(adversary.tier!)) &&
    (!types.length || types.includes(type)) &&
    (!range || adversary.attackRange === range) &&
    (!affordable || pointsLeft === undefined || points <= pointsLeft) &&
    words.every(word => adversary.name.toLowerCase().includes(word)),
  );
}

/** By name, or by a number with the highest first and then by name. */
export function sortEntries(entries: readonly BestiaryEntry[], sort: BestiarySort): BestiaryEntry[] {
  const byName = (a: BestiaryEntry, b: BestiaryEntry) => a.adversary.name.localeCompare(b.adversary.name);
  if (sort === 'name') return [...entries].sort(byName);

  const value = (entry: BestiaryEntry) => (sort === 'points' ? entry.points : entry.adversary[sort]) ?? -1;
  return [...entries].sort((a, b) => value(b) - value(a) || byName(a, b));
}

/** The active filters in words, such as "tier 1 or 2, Leader, Far range". Empty when there are none. */
export function describeFilters(
  { search, tiers, types, range, affordable }: BestiaryFilters,
  pointsLeft: number | undefined,
): string {
  return [
    tiers.length && `tier ${tiers.join(' or ')}`,
    types.length && types.map(titleCase).join(' or '),
    range && `${titleCase(range)} range`,
    affordable && pointsLeft !== undefined && (pointsLeft > 0 ? `${pointsLabel(pointsLeft)} or less` : 'no points left'),
    search.trim() && `“${search.trim()}”`,
  ].filter(Boolean).join(', ');
}

export function pointsLabel(points: number): string {
  return `${points} ${points === 1 ? 'point' : 'points'}`;
}
