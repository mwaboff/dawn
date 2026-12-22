import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { AdvancementChoice, DomainAccess, LevelUpOptionsResponse } from '../models/level-up-api.model';

/** Cards from a multiclass domain are limited to half the character's level, rounded up. */
export function multiclassDomainLevelCap(level: number): number {
  return Math.ceil(level / 2);
}

/**
 * The domains this level-up can take cards from: the ones the character already has, plus the
 * domain of a class being added in this same level-up, which the server can't know about yet.
 */
export function effectiveDomainAccess(
  options: Pick<LevelUpOptionsResponse, 'domainAccess' | 'nextLevel'>,
  choices: readonly AdvancementChoice[],
): DomainAccess[] {
  const newDomainId = choices.find(c => c.type === 'MULTICLASS')?.multiclassDomainId;
  if (newDomainId == null || options.domainAccess.some(a => a.domainId === newDomainId)) {
    return options.domainAccess;
  }
  return [...options.domainAccess, { domainId: newDomainId, maxLevel: multiclassDomainLevelCap(options.nextLevel) }];
}

export function domainCardLevel(card: CardData): number | undefined {
  return card.metadata?.['level'] as number | undefined;
}

export function isCardWithinAccess(card: CardData, access: readonly DomainAccess[]): boolean {
  const level = domainCardLevel(card);
  const domain = access.find(a => a.domainId === card.metadata?.['domainId']);
  return level != null && domain !== undefined && level <= domain.maxLevel;
}

/**
 * Catalog cards the player can be shown for these domains. Locked cards from a book the player
 * doesn't own carry no level or domain, so they can't be checked here and stay listed. Classic's grid
 * refuses to select them; the beta grid does not.
 */
export function selectableDomainCards(
  cards: readonly CardData[],
  access: readonly DomainAccess[],
  ownedCardIds: readonly number[],
): CardData[] {
  return cards.filter(c => !ownedCardIds.includes(c.id) && (c.restricted || isCardWithinAccess(c, access)));
}

/** Every card level any of the domains allows, for the catalog query. */
export function accessibleCardLevels(access: readonly DomainAccess[]): number[] {
  return Array.from({ length: Math.max(0, ...access.map(a => a.maxLevel)) }, (_, i) => i + 1);
}

/** A card's domain and level in one phrase, from whichever of the two are known: "Bone, level 2". */
export function domainCardFacts(domainName: string | undefined, level: number | undefined): string {
  if (level === undefined) return domainName ?? '';
  return domainName ? `${domainName}, level ${level}` : `Level ${level}`;
}
