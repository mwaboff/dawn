import { WeaponTrait } from '../../../../shared/models/weapon-api.model';
import { DiceSelection, DiceType } from '../../../../shared/models/dice-roller.model';

/**
 * What a printed amount refers to. Wording this doesn't know is `any`: the player still enters the
 * number, only without a helpful suggestion.
 */
export type AmountMeaning =
  | { readonly kind: 'any'; readonly least?: number; readonly limit?: number }
  | {
    readonly kind: 'trait';
    readonly trait: WeaponTrait | 'SPELLCAST';
    readonly upTo: boolean;
    /** The card's own "minimum 1". */
    readonly least?: number;
  }
  | { readonly kind: 'domainCards'; readonly domain: string }
  | { readonly kind: 'fear' }
  /** The number just spent or marked. */
  | { readonly kind: 'spent' }
  /** The total of the roll before it. */
  | { readonly kind: 'rollTotal' }
  /** Every token on the card. */
  | { readonly kind: 'cardTokens' }
  | { readonly kind: 'dice'; readonly dice: DiceSelection };

const DICE = /^(\d*)(d\d+)$/i;
const LIMIT = /^up to (\d+)/i;
const MINIMUM = /\bminimum (\d+)|^(\d+) or more\b/i;
const TRAIT = /\b(spellcast|agility|strength|finesse|instinct|presence|knowledge)\b/i;
const DOMAIN_CARDS = /.*\bnumber of (.+) domain cards/i;
const SPENT =
  /\b(hope|stress|tokens?)( you)? (spent|marked|transferred)\b|\bequal number\b|\bthat (many|number of) d\d/i;

export function readAmountText(text: string): AmountMeaning {
  const [, count, die] = DICE.exec(text) ?? [];
  if (die) return { kind: 'dice', dice: { type: die.toLowerCase() as DiceType, count: Number(count || 1) } };

  const [, minimum, orMore] = MINIMUM.exec(text) ?? [];
  const least = minimum ?? orMore;
  const trait = TRAIT.exec(text)?.[1];
  if (trait) {
    return {
      kind: 'trait',
      trait: trait.toUpperCase() as WeaponTrait | 'SPELLCAST',
      upTo: /^up to/i.test(text),
      ...(least && { least: Number(least) }),
    };
  }

  const domain = DOMAIN_CARDS.exec(text)?.[1];
  if (domain) return { kind: 'domainCards', domain };

  const limit = LIMIT.exec(text)?.[1];
  if (limit) return { kind: 'any', limit: Number(limit) };
  if (least) return { kind: 'any', least: Number(least) };

  if (/\bthe result\b/i.test(text)) return { kind: 'rollTotal' };
  if (/\bdice on this card\b/i.test(text)) return { kind: 'cardTokens' };
  if (/\bfear\b/i.test(text)) return { kind: 'fear' };
  if (SPENT.test(text)) return { kind: 'spent' };
  return { kind: 'any' };
}

/** "2 x the number of Stress marked" adds 2 for each die. Other wording adds nothing. */
export function modifierPerDie(text: string): number {
  return Number(/^(\d+) ?x /i.exec(text)?.[1] ?? 0);
}
