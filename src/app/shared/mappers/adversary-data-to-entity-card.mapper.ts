import { AdversaryData } from '../components/adversary-card/adversary-card.model';
import { CardFeature } from '../components/daggerheart-card/daggerheart-card.model';
import {
  EntityCardBadge,
  EntityCardData,
  EntityCardFeature,
  EntityCardStat,
} from '../components/entity-card/entity-card.model';
import { titleCase } from '../utils/text.utils';

/**
 * Adapts `AdversaryData` onto `EntityCardData`, for the reference page and the admin preview -- adversaries have no place in the generic `cardDataToEntityCard` pipeline
 * (`card-data-to-entity-card.mapper.ts`) because `AdversaryData` isn't a `CardData`, so this is a
 * dedicated, domain-aware mapper rather than a second generic pass.
 *
 * Field-by-field, following `EntityCardData`'s slot contract -- which fact goes where is fixed
 * across every card type now, so a GM who has learned to read a weapon can read an adversary:
 * - `eyebrow` is left unset so the tab reads "Adversary" from `CARD_TYPE_LABELS`, the same answer
 *   to "what am I looking at" every other card gives. It used to carry the adversary type, which
 *   made the tab mean "what kind of adversary" here and "what kind of card" everywhere else.
 * - `subtitle` is the adversary type ("Bruiser", title-cased -- see `titleCase`'s own doc comment
 *   on why raw `BRUISER` never reaches the UI). It is the qualifying noun within the kind, which
 *   is what `subtitle` is for now that the tab cannot carry a subtype. The type name is real text
 *   at every `size` that renders a subtitle, so elite/minion/solo status is legible without a
 *   body (WCAG 1.4.1).
 * - `badges[0]` is the tier, as `{ label: 'Tier', value }`. Tier is the power-level
 *   scalar every card type now leads its header with -- an adversary's Tier chip sits exactly
 *   where a weapon's does -- so it belongs in `badges`, not in `subtitle` where it used to live
 *   competing with the type for the same line. Badges therefore always have at least one entry.
 * - `stats` is the numbers ledger (Difficulty/HP/Stress/Evasion/Major/Severe/Atk), each a
 *   `{ label, value }` cell the card draws as a small uppercase label over its number -- the label
 *   is never baked into the value string, because a bare "8 4 12 15" says nothing on its own the
 *   way a weapon's "2d8+1 phys" does, and the card, not the mapper, owns how the pairing is drawn.
 * - `meta` carries the named facts a bare number can't: the attack line (weapon/range/damage,
 *   already assembled the same way `run-adversary-detail.ts`'s `attackDetailLabel` is), each
 *   Experience, and Motives & Tactics. Labels carry no colon -- the card's two-column grid is what
 *   separates label from value.
 * - `description` maps straight across. A feature's type ("Reaction") leads its tags, because the
 *   card has no subtitle slot for a feature.
 */
export function adversaryToEntityCard(adversary: AdversaryData): EntityCardData {
  // Same redacted-stub short-circuit as `cardDataToEntityCard` -- a restricted adversary carries
  // nothing else safe to read. `EntityCard` draws the locked face itself off the flag, so this stops short of
  // inventing a name/description the way it used to.
  if (adversary.restricted) {
    return { id: adversary.id, cardType: 'adversary', restricted: true, expansionName: adversary.expansionName };
  }

  const stats = buildStats(adversary);
  const meta = buildMeta(adversary);
  const features = adversary.features?.length ? adversary.features.map(mapFeature) : undefined;

  return {
    id: adversary.id,
    name: adversary.name,
    cardType: 'adversary',
    subtitle: titleCase(adversary.adversaryType),
    badges: [{ label: 'Tier', value: String(adversary.tier) }],
    stats: stats.length ? stats : undefined,
    meta: meta.length ? meta : undefined,
    description: adversary.description || undefined,
    features,
  };
}

function buildStats(adversary: AdversaryData): EntityCardStat[] {
  const stats: EntityCardStat[] = [];
  if (adversary.difficulty !== undefined) stats.push({ label: 'Difficulty', value: String(adversary.difficulty) });
  if (adversary.hitPointMax !== undefined) stats.push({ label: 'HP', value: String(adversary.hitPointMax) });
  if (adversary.stressMax !== undefined) stats.push({ label: 'Stress', value: String(adversary.stressMax) });
  if (adversary.evasion !== undefined) stats.push({ label: 'Evasion', value: String(adversary.evasion) });
  if (adversary.majorThreshold !== undefined) stats.push({ label: 'Major', value: String(adversary.majorThreshold) });
  if (adversary.severeThreshold !== undefined) stats.push({ label: 'Severe', value: String(adversary.severeThreshold) });
  if (adversary.attackModifier !== undefined) {
    stats.push({ label: 'Atk', value: formatModifier(adversary.attackModifier) });
  }
  return stats;
}

function buildMeta(adversary: AdversaryData): EntityCardBadge[] {
  const meta: EntityCardBadge[] = [];

  const attack = formatAttack(adversary);
  if (attack) meta.push({ label: 'Attack', value: attack });

  for (const experience of adversary.experiences ?? []) {
    meta.push({ label: experience.description, value: formatModifier(experience.modifier) });
  }

  if (adversary.motivesAndTactics) {
    meta.push({ label: 'Motives & Tactics', value: adversary.motivesAndTactics });
  }

  return meta;
}

/**
 * `Claws · Very Close · 1d12+2 phy` -- same assembly and reasoning as `run-adversary-detail.ts`'s
 * `attackDetailLabel`: the range enum is title-cased, and `damage.notation` is the backend's
 * already-formatted printed line (already ending in "phy"/"mag" for every adversary), so nothing
 * else is appended to it.
 */
function formatAttack(adversary: AdversaryData): string | undefined {
  if (!adversary.weaponName) return undefined;
  return [adversary.weaponName, titleCase(adversary.attackRange) || undefined, adversary.damage?.notation]
    .filter((part): part is string => !!part)
    .join(' · ');
}

function formatModifier(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

function mapFeature(feature: CardFeature): EntityCardFeature {
  const tags = [feature.subtitle, ...(feature.tags ?? [])].filter((tag): tag is string => !!tag);
  return {
    name: feature.name || undefined,
    description: feature.description,
    tags: tags.length ? tags : undefined,
  };
}
