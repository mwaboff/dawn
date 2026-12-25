import { EncounterAdversaryResponse, EncounterResponse } from '../models/encounter-api.model';

/** Lists of a GM's encounters say this for an empty roster, where the tiers would be. */
export const NO_ADVERSARIES = 'No adversaries yet';

function effectiveAdversaryTier(entry: EncounterAdversaryResponse): number | undefined {
  return entry.tierOverride ?? entry.adversary?.tier;
}

/**
 * "Tier 2", "Tier 1–3" across a mixed-tier roster, or "Mixed Tier" when no tier can be resolved
 * at all. Prefers the server's own rolled-up `tier` (null only for a deliberately multi-tier
 * encounter), then the lowest and highest tier the server reports. Neither needs
 * `?expand=adversaryDetails`. The adversaries' own tiers only matter for an encounter that came
 * without those.
 *
 * Single source for every surface that displays an encounter's tier. A list that has something else to say for
 * an empty roster says `NO_ADVERSARIES` instead.
 */
export function tierRangeLabel(encounter: EncounterResponse): string {
  if (encounter.tier !== undefined && encounter.tier !== null) return `Tier ${encounter.tier}`;

  const tiers = [encounter.lowestTier, encounter.highestTier, ...encounter.adversaries.map(effectiveAdversaryTier)]
    .filter((t): t is number => t !== undefined);
  if (tiers.length === 0) return 'Mixed Tier';
  const min = Math.min(...tiers);
  const max = Math.max(...tiers);
  return min === max ? `Tier ${min}` : `Tier ${min}–${max}`;
}
