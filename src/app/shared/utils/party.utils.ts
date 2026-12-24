import { CampaignResponse } from '../models/campaign-api.model';
import { tierForLevel } from './tier.utils';

/** The server's limit. */
export const MAX_PARTY_SIZE = 12;
/** When nothing says how many play. */
export const DEFAULT_PARTY_SIZE = 4;

/** What a campaign's player characters say about the fights to build for them. */
export interface Party {
  characters: number;
  size: number;
  /** The tier most of them are in. The higher one when it is a tie. */
  tier: number;
  lowestLevel: number;
  highestLevel: number;
}

/** Null without characters. NPCs don't count. Needs `?expand=playerCharacters`. */
export function partyOf(campaign: CampaignResponse): Party | null {
  const levels = (campaign.playerCharacters ?? []).map(character => character.level);
  if (levels.length === 0) return null;

  const tiers = levels.map(tierForLevel);
  const inTier = (tier: number) => tiers.filter(other => other === tier).length;
  return {
    characters: levels.length,
    size: Math.min(levels.length, MAX_PARTY_SIZE),
    tier: tiers.reduce((best, tier) => inTier(tier) > inTier(best) || (inTier(tier) === inTier(best) && tier > best) ? tier : best),
    lowestLevel: Math.min(...levels),
    highestLevel: Math.max(...levels),
  };
}
