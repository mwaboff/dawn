/**
 * Battle Point math from the Daggerheart adversary-building rules
 * (`resources/rules/chapters/core-04-adversaries-and-environments.md`).
 *
 * Mirrors `core`'s `BattlePointCalculator` exactly. The server's numbers count for what is saved;
 * this copy is for what is on screen but not saved yet, such as the next adversary a GM might add.
 */

export type AdversaryTypeKey =
  | 'MINION'
  | 'SOCIAL'
  | 'SUPPORT'
  | 'HORDE'
  | 'RANGED'
  | 'SKULK'
  | 'STANDARD'
  | 'LEADER'
  | 'BRUISER'
  | 'SOLO';

/** Per-instance input to `spentPoints` — just enough to know what it costs. */
export interface BattlePointAdversaryInstance {
  adversaryType: AdversaryTypeKey;
}

/** The adjustments a GM chooses. */
export interface ChosenAdjustments {
  easier?: boolean;
  harder?: boolean;
  bonusDamage?: boolean;
  lowerTier?: boolean;
}

/** All six. The last two follow from the roster, see `battleBudget`. */
export interface BattlePointAdjustments extends ChosenAdjustments {
  twoPlusSolos?: boolean;
  noElites?: boolean;
}

export interface BattleBudget {
  spent: number;
  suggested: number;
  /** Below 0 is over budget. */
  left: number;
  adjustments: BattlePointAdjustments;
}

/** What the server's numbers give away about adversaries whose type it keeps back, see `hiddenShare`. */
export interface HiddenShare {
  points: number;
  solos: number;
  elite: boolean;
}

const TYPE_COSTS: Record<AdversaryTypeKey, number> = {
  MINION: 1,
  SOCIAL: 1,
  SUPPORT: 1,
  HORDE: 2,
  RANGED: 2,
  SKULK: 2,
  STANDARD: 2,
  LEADER: 3,
  BRUISER: 4,
  SOLO: 5,
};

/** Every type, the cheapest first. */
export const ADVERSARY_TYPES = Object.keys(TYPE_COSTS) as readonly AdversaryTypeKey[];

/** The heavier threats. A fight without any of them gets a point extra. */
export const ELITE_ADVERSARY_TYPES: ReadonlySet<string> = new Set(['BRUISER', 'HORDE', 'LEADER', 'SOLO']);

export const ADJUSTMENT_DELTAS: Readonly<Record<keyof BattlePointAdjustments, number>> = {
  easier: -1,
  twoPlusSolos: -2,
  bonusDamage: -2,
  lowerTier: 1,
  noElites: 1,
  harder: 2,
};

/** `(3 * partySize) + 2 + sum(adjustment deltas)`. */
export function suggestedBudget(partySize: number, adjustments: BattlePointAdjustments = {}): number {
  const adjustmentTotal = (Object.keys(ADJUSTMENT_DELTAS) as (keyof BattlePointAdjustments)[])
    .reduce((sum, key) => sum + (adjustments[key] ? ADJUSTMENT_DELTAS[key] : 0), 0);
  return 3 * partySize + 2 + adjustmentTotal;
}

/** The printed cost of one adversary. Minions have none: they are paid for per group. */
export function pointCostForType(type: Exclude<AdversaryTypeKey, 'MINION'>): number {
  return TYPE_COSTS[type];
}

/**
 * `1 point per group of Minions equal to party size` + the per-type cost of every other instance.
 * A party size of 0 is treated as 1 for the minion grouping, matching the backend's `Math.max`
 * guard against a divide-by-zero.
 */
export function spentPoints(instances: BattlePointAdversaryInstance[], partySize: number): number {
  const minionCount = instances.filter(i => i.adversaryType === 'MINION').length;
  const minionGroups = Math.ceil(minionCount / Math.max(partySize, 1));
  const everythingElse = instances
    .filter(i => i.adversaryType !== 'MINION')
    .reduce((sum, i) => sum + TYPE_COSTS[i.adversaryType], 0);
  return minionGroups + everythingElse;
}

/**
 * Points spent and points to spend for a fight that holds these types, one entry per adversary. The two
 * adjustments that follow from the roster are worked out here, so adding one adversary can change both.
 */
export function battleBudget(
  types: readonly AdversaryTypeKey[],
  partySize: number,
  chosen: ChosenAdjustments = {},
  hidden?: HiddenShare,
): BattleBudget {
  const adjustments: BattlePointAdjustments = {
    ...chosen,
    twoPlusSolos: countSolos(types) + (hidden?.solos ?? 0) >= 2,
    noElites: (types.length > 0 || !!hidden) && !hidden?.elite && !hasElite(types),
  };
  const spent = spentPoints(types.map(adversaryType => ({ adversaryType })), partySize) + (hidden?.points ?? 0);
  const suggested = suggestedBudget(partySize, adjustments);
  return { spent, suggested, left: suggested - spent, adjustments };
}

/**
 * The part of a saved fight's numbers that the visible types don't explain. It belongs to adversaries
 * from a book the user doesn't have, which arrive without a type.
 */
export function hiddenShare(
  visibleTypes: readonly AdversaryTypeKey[],
  partySize: number,
  saved: Pick<BattleBudget, 'spent' | 'adjustments'>,
): HiddenShare {
  return {
    points: saved.spent - battleBudget(visibleTypes, partySize).spent,
    solos: saved.adjustments.twoPlusSolos ? Math.max(0, 2 - countSolos(visibleTypes)) : 0,
    elite: !saved.adjustments.noElites && !hasElite(visibleTypes),
  };
}

/**
 * What each row adds to `spentPoints`, so that the rows always add up to the total. Minions of different
 * kinds fill the same groups, so a row of them can cost less than it would alone, or nothing.
 */
export function pointsByRow(rows: readonly { type: AdversaryTypeKey; count: number }[], partySize: number): number[] {
  const upTo = (end: number) => spentPoints(
    rows.slice(0, end).flatMap(({ type, count }) => Array.from({ length: count }, () => ({ adversaryType: type }))),
    partySize,
  );
  return rows.map((_, index) => upTo(index + 1) - upTo(index));
}

function countSolos(types: readonly AdversaryTypeKey[]): number {
  return types.filter(type => type === 'SOLO').length;
}

function hasElite(types: readonly AdversaryTypeKey[]): boolean {
  return types.some(type => ELITE_ADVERSARY_TYPES.has(type));
}
