import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { DomainAccess } from '../models/level-up-api.model';
import { domainCardLevel, isCardWithinAccess } from './domain-access.utils';

/** A trade swaps one card for one of the same level or lower that the character could take. */
export function isLegalTradeIn(
  card: CardData,
  tradedOutLevel: number | undefined,
  access: readonly DomainAccess[],
): boolean {
  const level = domainCardLevel(card);
  return level != null && tradedOutLevel != null && level <= tradedOutLevel && isCardWithinAccess(card, access);
}
