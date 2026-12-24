import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import { AdversaryTypeKey } from '../../../shared/utils/battle-points.utils';

/** One adversary in the fight being built, saved or not. */
export interface FightCopy {
  localId: string;
  adversaryId: number;
  /** Has no type or tier when it is from a book the user doesn't have. */
  adversary: AdversaryData;
  label?: string;
  tierOverride?: number;
  /** Added since the last save. */
  isNew?: boolean;
  /** Taken out, but not saved yet, so that it can come back as it was. Higher was taken out later. */
  removedAt?: number;
}

/** All copies of one adversary. */
export interface FightRow {
  adversary: AdversaryData;
  /** Missing for an adversary the user may not see. */
  type?: AdversaryTypeKey;
  copies: readonly FightCopy[];
  removed: readonly FightCopy[];
  /** Battle Points this row adds to the total. Missing when the type is. */
  points?: number;
}
