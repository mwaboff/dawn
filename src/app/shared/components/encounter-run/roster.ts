import { mapAdversaryToAdversaryData } from '../../mappers/adversary.mapper';
import { EncounterRunAdversaryResponse } from '../../models/encounter-run-api.model';
import { DamageSource, isWeakenedHorde, minionNumber, shownDamage } from '../../utils/adversary-damage.utils';
import { improvisedTierStats } from '../../utils/improvised-tier-stats.utils';
import { titleCase } from '../../utils/text.utils';
import { AdversaryData } from '../adversary-card/adversary-card.model';
import { AdversaryGroup, groupAdversaries } from './adversary-names';

/** The numbers of an adversary as they are in this fight, after a change of tier and with its marks. */
export interface FightNumbers {
  readonly type: string;
  readonly tier?: number;
  /** The tier it was changed from. */
  readonly tierBefore?: number;
  readonly difficulty?: number;
  readonly majorThreshold?: number;
  readonly severeThreshold?: number;
  /** Instead of thresholds. See `minionNumber`. */
  readonly minionNumber?: number;
  readonly attackModifier?: number;
  readonly damage?: string;
  readonly damageBefore?: string;
  readonly isWeakened: boolean;
}

/** One row of the roster, and one stat block: an adversary, or all Minions of one kind together. */
export interface RosterEntry extends AdversaryGroup {
  /** That of its first creature. */
  readonly id: number;
  readonly defeatedCount: number;
  readonly isDefeated: boolean;
  /** In this GM turn. */
  readonly spotlightsTaken: number;
  /** The same in words, empty if it has not acted. */
  readonly acted: string;
  /** How often it can be in the spotlight in one GM turn, if a feature says so with a number. */
  readonly spotlightLimit?: number;
  /** By name, the ones that change rolls first. */
  readonly conditions: readonly string[];
  /** Every Stress is marked, which makes it Vulnerable. */
  readonly hasFullStress: boolean;
  readonly statBlock?: AdversaryData;
  readonly numbers?: FightNumbers;
}

/** Defeated adversaries keep their place, so that the same click takes a mark back. */
export function rosterOf(adversaries: readonly EncounterRunAdversaryResponse[]): RosterEntry[] {
  return groupAdversaries(adversaries).map(entryOf);
}

function entryOf({ name, creatures, isMinions }: AdversaryGroup): RosterEntry {
  const [first] = creatures;
  const statBlock = first.adversary && mapAdversaryToAdversaryData(first.adversary);
  const defeatedCount = creatures.filter(row => row.isDefeated).length;
  const hasFullStress = !isMinions && first.stressMax > 0 && first.stressMarked >= first.stressMax;
  const spotlightsTaken = creatures.reduce((sum, row) => sum + row.spotlightsTaken, 0);
  const spotlightLimit = relentlessNumber(statBlock?.features?.map(feature => feature.name) ?? []);
  return {
    id: first.id,
    name,
    creatures,
    isMinions,
    defeatedCount,
    isDefeated: defeatedCount === creatures.length,
    spotlightsTaken,
    spotlightLimit,
    acted: actedText(spotlightsTaken, spotlightLimit),
    conditions: conditionsOf(creatures, hasFullStress),
    hasFullStress,
    statBlock,
    numbers: statBlock && !statBlock.restricted ? numbersOf(first, statBlock) : undefined,
  };
}

/** The book's own conditions, in the order in which a GM has to know them. */
export const CONDITIONS: readonly string[] = ['Vulnerable', 'Restrained', 'Hidden'];

function conditionsOf(creatures: readonly EncounterRunAdversaryResponse[], hasFullStress: boolean): string[] {
  const names = creatures.flatMap(row => row.conditions.flatMap(({ name }) => name ?? []));
  const all = [...new Set(hasFullStress ? ['Vulnerable', ...names] : names)];
  const place = (name: string) => (CONDITIONS.includes(name) ? CONDITIONS.indexOf(name) : CONDITIONS.length);
  return all.sort((a, b) => place(a) - place(b));
}

function actedText(taken: number, limit?: number): string {
  if (taken === 0) return '';
  if (limit !== undefined) return `Acted ${taken} of ${limit}`;
  return taken === 1 ? 'Acted' : `Acted ${taken} times`;
}

/** "Relentless (3)" allows three spotlights in a GM turn. Some say "(X)", which only the GM can count. */
function relentlessNumber(featureNames: readonly string[]): number | undefined {
  const number = featureNames.map(name => /^Relentless \((\d+)\)/.exec(name)?.[1]).find(found => found !== undefined);
  return number === undefined ? undefined : Number(number);
}

function numbersOf(row: EncounterRunAdversaryResponse, statBlock: AdversaryData): FightNumbers {
  const isChanged = row.tierOverride !== undefined && row.tierOverride !== statBlock.tier;
  const changed = isChanged ? improvisedTierStats(row.tierOverride!) : undefined;
  const source: DamageSource = {
    printed: statBlock.damage?.notation,
    featureNames: statBlock.features?.map(({ name }) => name) ?? [],
    hitPointsMarked: row.hitPointsMarked,
    hitPointMax: row.hitPointMax,
    tierDamage: changed?.damageDiceDisplay,
  };
  const { damage, before } = shownDamage(source);
  return {
    type: titleCase(statBlock.adversaryType),
    tier: changed?.tier ?? statBlock.tier,
    tierBefore: changed && statBlock.tier,
    difficulty: changed?.difficulty ?? statBlock.difficulty,
    majorThreshold: changed?.majorThreshold ?? statBlock.majorThreshold,
    severeThreshold: changed?.severeThreshold ?? statBlock.severeThreshold,
    minionNumber: minionNumber(source.featureNames),
    attackModifier: changed?.attackModifier ?? statBlock.attackModifier,
    damage,
    damageBefore: before,
    isWeakened: isWeakenedHorde(source),
  };
}
