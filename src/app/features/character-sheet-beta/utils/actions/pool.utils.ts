import { clearMarked, gainCapped } from '../../components/rest/utils/rest-track.utils';
import { ActionSheet, ActionSource } from '../../models/card-action.model';

/** The resources an action can change. A card's countdown is kept in its tokens. */
export type Pool = 'HOPE' | 'STRESS' | 'HIT_POINT' | 'ARMOR_SLOT' | 'TOKEN' | 'COUNTDOWN_TICK';

export interface PoolLevels {
  readonly hopeMarked: number;
  readonly stressMarked: number;
  readonly hitPointMarked: number;
  readonly armorMarked: number;
  readonly tokens: number;
}

const LEVEL: Readonly<Record<Pool, keyof PoolLevels>> = {
  HOPE: 'hopeMarked',
  STRESS: 'stressMarked',
  HIT_POINT: 'hitPointMarked',
  ARMOR_SLOT: 'armorMarked',
  TOKEN: 'tokens',
  COUNTDOWN_TICK: 'tokens',
};

/** The most tokens the API accepts on one card. */
export const MAX_TOKENS = 99;

export function isPool(resource: string | undefined): resource is Pool {
  return resource !== undefined && Object.hasOwn(LEVEL, resource);
}

/** Hope and tokens are held and spent. The others are slots that are marked and cleared. */
export function isHeld(pool: Pool): boolean {
  return pool === 'HOPE' || LEVEL[pool] === 'tokens';
}

export function levelsOf(source: ActionSource, sheet: ActionSheet): PoolLevels {
  const { hopeMarked, stressMarked, hitPointMarked, armorMarked } = sheet;
  return { hopeMarked, stressMarked, hitPointMarked, armorMarked, tokens: source.tokens };
}

function maximum(pool: Pool, sheet: ActionSheet): number {
  switch (pool) {
    case 'HOPE': return sheet.hopeMax;
    case 'STRESS': return sheet.stressMax;
    case 'HIT_POINT': return sheet.hitPointMax;
    case 'ARMOR_SLOT': return sheet.armorMax;
    default: return MAX_TOKENS;
  }
}

/** How much the character can spend or mark. */
export function payable(pool: Pool, levels: PoolLevels, sheet: ActionSheet): number {
  const level = levels[LEVEL[pool]];
  return isHeld(pool) ? level : Math.max(0, maximum(pool, sheet) - level);
}

/** How much the character can gain or clear. */
export function restorable(pool: Pool, levels: PoolLevels, sheet: ActionSheet): number {
  const level = levels[LEVEL[pool]];
  return isHeld(pool) ? Math.max(0, maximum(pool, sheet) - level) : level;
}

export function pay(levels: PoolLevels, pool: Pool, amount: number, sheet: ActionSheet): PoolLevels {
  if (pool === 'STRESS') return markStress(levels, amount, sheet);
  const level = levels[LEVEL[pool]];
  return { ...levels, [LEVEL[pool]]: isHeld(pool) ? level - amount : level + amount };
}

/** Stress that doesn't fit marks 1 Hit Point in total, however much is left over. */
function markStress(levels: PoolLevels, amount: number, sheet: ActionSheet): PoolLevels {
  const free = payable('STRESS', levels, sheet);
  return {
    ...levels,
    stressMarked: levels.stressMarked + Math.min(free, amount),
    hitPointMarked: levels.hitPointMarked + (amount > free ? 1 : 0),
  };
}

export function restore(levels: PoolLevels, pool: Pool, amount: number, sheet: ActionSheet): PoolLevels {
  // A countdown starts at its number, whatever was left of the last one.
  if (pool === 'COUNTDOWN_TICK') return { ...levels, tokens: amount };

  const level = levels[LEVEL[pool]];
  const next = isHeld(pool)
    ? gainCapped(level, amount, maximum(pool, sheet)).next
    : clearMarked(level, amount).next;
  return { ...levels, [LEVEL[pool]]: next };
}
