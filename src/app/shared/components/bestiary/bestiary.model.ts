import { AdversaryData } from '../adversary-card/adversary-card.model';
import { WeaponRange } from '../../models/weapon-api.model';
import { AdversaryTypeKey } from '../../utils/battle-points.utils';
import { SearchField } from './bestiary-search.utils';

/** One press of "Add": an adversary, or a whole group of Minions. */
export interface BestiaryPick {
  adversary: AdversaryData;
  /** 1, or the party size for a Minion. */
  count: number;
  /** Battle Points that `count` of them cost. */
  points: number;
}

/** How many of one adversary are not in the fight yet, in a host that has to ask a server. */
export interface AddProgress {
  readonly onTheWay: number;
  readonly failed: number;
  /** Nobody knows whether these arrived. */
  readonly unknown: number;
}

export interface BestiaryEntry extends BestiaryPick {
  type: AdversaryTypeKey;
  fields: readonly SearchField[];
}

/** An entry in the list, with why the search found it when the row doesn't show that by itself. */
export interface BestiaryMatch extends BestiaryEntry {
  foundIn?: string;
}

/** The points left once a pick is in the fight; below 0 is over. It can depend on what the fight holds. */
export type PointsLeftWith = (pick: BestiaryPick) => number;

export interface BestiaryFilters {
  search: string;
  tiers: readonly number[];
  types: readonly AdversaryTypeKey[];
  range: WeaponRange | null;
  /** Only what fits the points left. */
  affordable: boolean;
}

export const NO_FILTERS: BestiaryFilters = { search: '', tiers: [], types: [], range: null, affordable: false };

export interface BestiarySort {
  by: 'name' | 'points' | 'difficulty' | 'hitPointMax' | 'stressMax';
  descending: boolean;
}
