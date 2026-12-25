import { DamageType } from './weapon-api.model';

export type DiceType = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';

export const DICE_TYPES: readonly DiceType[] =
  ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'] as const;

export const DICE_SIDES: Readonly<Record<DiceType, number>> = {
  d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20, d100: 100,
};

export interface DiceSelection {
  type: DiceType;
  count: number;
}

export interface RollModifier {
  label: string;
  value: number;
}

export type AdvantageState = 'advantage' | 'disadvantage';

/** How a roll is read once the dice land. Leave everything out for the plain total. */
export interface RollReadingOptions {
  /** The result is the highest die instead of the sum. Every die is still shown. */
  takeHighest?: boolean;
  /** The same with the lowest die. */
  takeLowest?: boolean;
  /** Show every die in `dice` under the total, and any modifier. */
  showDice?: boolean;
  /** Names the damage next to the total. An either/or weapon's type is chosen before rolling. */
  damageType?: Exclude<DamageType, 'PHYSICAL_AND_MAGIC'>;
  /** Marks a reaction roll. Its duality dice give no Hope or Fear, but can still be a critical. */
  reaction?: boolean;
}

export interface RollRequest extends RollReadingOptions {
  /** Pools of the same die size are added together. */
  dice: DiceSelection[];
  includeDuality: boolean;
  label?: string;
  modifiers?: RollModifier[];
  /** Action and reaction rolls only — never set for damage rolls. */
  advantage?: AdvantageState;
  /** Roll immediately on consumption instead of only pre-filling the tray. */
  autoRoll?: boolean;
}

export interface DieResult {
  type: DiceType;
  value: number;
}

export interface DualityResult {
  hope: number;
  fear: number;
  /** Null on a reaction roll whose dice don't match. */
  outcome: 'hope' | 'fear' | 'crit' | null;
}

export interface RollResult extends RollReadingOptions {
  id: string;
  timestamp: number;
  diceResults: DieResult[];
  duality: DualityResult | null;
  modifiers: RollModifier[];
  modifierTotal: number;
  advantage: AdvantageState | null;
  total: number;
  label?: string;
}

export const DICE_ROLLER_THEMES = ['tavern-scroll'] as const;
export type DiceRollerTheme = 'tavern-scroll';
