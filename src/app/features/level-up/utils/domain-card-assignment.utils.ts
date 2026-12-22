import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { domainCardLevel } from './domain-access.utils';

export interface DomainCardAssignment {
  /** The card every level-up grants. */
  endOfLevel: CardData;
  /** One per extra-card advancement, in the same order as the caps. */
  extras: CardData[];
  /** Cards granted by a new subclass feature. */
  bonus: CardData[];
}

/**
 * Decides which picked card fills which grant. Only extra cards have a cap of their own, so the
 * order the player picked in is kept when it is legal; otherwise the lowest-level picks become
 * the extra cards. Returns null when no arrangement is legal.
 */
export function assignDomainCards(
  cards: readonly CardData[],
  extraCaps: readonly number[],
): DomainCardAssignment | null {
  const extraCount = extraCaps.length;
  if (cards.length < 1 + extraCount) return null;

  const level = (card: CardData) => domainCardLevel(card) ?? 0;
  const fits = (extras: readonly CardData[]) => extras.every((card, i) => level(card) <= extraCaps[i]);

  const pickedExtras = cards.slice(1, 1 + extraCount);
  if (fits(pickedExtras)) {
    return { endOfLevel: cards[0], extras: pickedExtras, bonus: cards.slice(1 + extraCount) };
  }

  const lowestExtras = [...cards].sort((a, b) => level(a) - level(b)).slice(0, extraCount).reverse();
  if (!fits(lowestExtras)) return null;

  const [endOfLevel, ...bonus] = cards.filter(c => !lowestExtras.includes(c));
  return { endOfLevel, extras: lowestExtras, bonus };
}

/** Explains the extra cards' caps when they are lower than the new level; null when they aren't. */
export function extraCardCapNotice(extraCaps: readonly number[], nextLevel: number): string | null {
  if (!extraCaps.some(cap => cap < nextLevel)) return null;
  return extraCaps.length === 1
    ? `Your extra card can be level ${extraCaps[0]} at most, because it uses a slot from an earlier tier.`
    : `Your extra cards can be level ${extraCaps.join(' and level ')} at most, because of the tiers their slots come from.`;
}
