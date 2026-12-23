import { AdversaryData } from '../adversary-card/adversary-card.model';
import { WeaponRange } from '../../models/weapon-api.model';
import { AdversaryTypeKey } from '../../utils/battle-points.utils';

/** One press of "Add": an adversary, or a whole group of Minions. */
export interface BestiaryPick {
  adversary: AdversaryData;
  /** 1, or the party size for a Minion. */
  count: number;
  /** Battle Points that `count` of them cost. */
  points: number;
}

export interface BestiaryEntry extends BestiaryPick {
  type: AdversaryTypeKey;
}

export interface BestiaryFilters {
  search: string;
  tiers: readonly number[];
  types: readonly AdversaryTypeKey[];
  range: WeaponRange | null;
  /** Only what the points left can pay for. */
  affordable: boolean;
}

export const NO_FILTERS: BestiaryFilters = { search: '', tiers: [], types: [], range: null, affordable: false };

export type BestiarySort = 'name' | 'points' | 'difficulty' | 'hitPointMax' | 'stressMax';
