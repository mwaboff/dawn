import {
  StepModifierConditionResponse,
  StepModifierResponse,
} from '../../../../shared/models/feature-action-api.model';
import { WeaponTrait } from '../../../../shared/models/weapon-api.model';
import { SourcedModifier } from '../../../character-sheet/utils/modifier-calculator.utils';
import { ActionSheet, ActionSource } from '../../models/card-action.model';
import { isInEffect } from './action-state.utils';
import { loadoutMet } from './loadout.utils';

/**
 * Bonuses of a printed size from equipped cards: passive ones, and those switched on. Advantage is
 * a tag on the action rather than a number, so it isn't one of them.
 */
export function fixedBonuses(equipped: readonly ActionSource[], sheet: ActionSheet): SourcedModifier[] {
  return bonuses(equipped, sheet, modifier => modifier.value ?? null);
}

/**
 * Bonuses worked out from the sheet, such as half of Agility. `sheet` must already include the
 * fixed ones, because they can change the numbers these start from.
 */
export function calculatedBonuses(equipped: readonly ActionSource[], sheet: ActionSheet): SourcedModifier[] {
  return bonuses(equipped, sheet, modifier => calculatedValue(modifier.valueSource, sheet))
    .map(bonus => asDifference(bonus, sheet));
}

/**
 * A trait set to a calculated number, as the difference from what it is now. Setting comes before
 * adding when bonuses are applied, so the fixed ones would otherwise be added to it again.
 */
function asDifference(bonus: SourcedModifier, sheet: ActionSheet): SourcedModifier {
  if (bonus.operation !== 'SET' || !Object.hasOwn(sheet.traits, bonus.target)) return bonus;
  return { ...bonus, operation: 'ADD', value: bonus.value - sheet.traits[bonus.target as WeaponTrait] };
}

/** The bonuses to attack and damage rolls, labelled with their card for the dice tray. */
export function rollBonuses(
  equipped: readonly ActionSource[],
  sheet: ActionSheet,
): Pick<ActionSheet, 'attackBonuses' | 'damageBonuses'> {
  const all = [...fixedBonuses(equipped, sheet), ...calculatedBonuses(equipped, sheet)];
  const addedTo = (target: string) => all
    .filter(bonus => bonus.target === target && bonus.operation === 'ADD')
    .map(({ sourceName, value }) => ({ label: sourceName, value }));
  return { attackBonuses: addedTo('ATTACK_ROLL'), damageBonuses: addedTo('DAMAGE_ROLL') };
}

function bonuses(
  equipped: readonly ActionSource[],
  sheet: ActionSheet,
  valueOf: (modifier: StepModifierResponse) => number | null,
): SourcedModifier[] {
  return equipped.flatMap(source => source.actions
    .filter(action => isInEffect(action, source) && loadoutMet(action, sheet))
    .flatMap(action => action.steps)
    .flatMap(({ stepType, payer, modifier }) => {
      if (stepType !== 'MODIFY_STAT' || payer !== 'SELF' || !modifier || modifier.target === 'ADVANTAGE') return [];
      const { target, operation, condition } = modifier;
      const value = conditionMet(condition, sheet) ? valueOf(modifier) : null;
      return value === null ? [] : [{ target, operation, value, sourceName: source.name }];
    }));
}

function calculatedValue(valueSource: StepModifierResponse['valueSource'], sheet: ActionSheet): number | null {
  switch (valueSource) {
    // Fractions round up, and a negative trait gives no bonus rather than a penalty.
    case 'HALF_AGILITY': return Math.max(0, Math.ceil(sheet.traits.AGILITY / 2));
    case 'SPELLCAST_TRAIT': return sheet.spellcastTrait;
    case 'PROFICIENCY': return sheet.proficiency;
    case 'STRESS_MARKED': return sheet.stressMarked;
    default: return null;
  }
}

function conditionMet(condition: StepModifierConditionResponse | undefined, sheet: ActionSheet): boolean {
  if (!condition) return true;
  const actual = conditionValue(condition.stat, sheet);
  switch (condition.comparator) {
    case 'EQ': return actual === condition.value;
    case 'NEQ': return actual !== condition.value;
    case 'LT': return actual < condition.value;
    case 'LTE': return actual <= condition.value;
    case 'GT': return actual > condition.value;
    case 'GTE': return actual >= condition.value;
  }
}

function conditionValue(stat: StepModifierConditionResponse['stat'], sheet: ActionSheet): number {
  switch (stat) {
    case 'STRESS_UNMARKED': return sheet.stressMax - sheet.stressMarked;
    case 'HIT_POINTS_UNMARKED': return sheet.hitPointMax - sheet.hitPointMarked;
    case 'HOPE': return sheet.hopeMarked;
    case 'EQUIPPED_ARMOR': return sheet.armorEquipped ? 1 : 0;
  }
}
