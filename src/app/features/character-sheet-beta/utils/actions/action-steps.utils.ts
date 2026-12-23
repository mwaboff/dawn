import {
  FeatureActionResponse,
  FeatureActionStepResponse,
  StepDamageResponse,
} from '../../../../shared/models/feature-action-api.model';
import { DiceType } from '../../../../shared/models/dice-roller.model';
import { ActionSheet, ActionSource } from '../../models/card-action.model';
import { AmountMeaning, modifierPerDie, readAmountText } from './amount-text.utils';
import { Pool, isHeld, isPool } from './pool.utils';

/** A step that changes one of the character's own resources. */
export type ResourceStep = FeatureActionStepResponse & { readonly resource: Pool };

/** The steps one button carries out. */
export type ButtonSteps = readonly FeatureActionStepResponse[];

const RESOURCE_STEP_TYPES = ['SPEND_RESOURCE', 'GAIN_RESOURCE', 'CLEAR_RESOURCE'];

export function isResourceStep(step: FeatureActionStepResponse): step is ResourceStep {
  return RESOURCE_STEP_TYPES.includes(step.stepType) && step.payer === 'SELF' && isPool(step.resource);
}

/** True when the step uses something up. Clearing tokens takes them off the card, so it does. */
export function isPayment(step: ResourceStep): boolean {
  return step.stepType === 'SPEND_RESOURCE' || (step.stepType === 'CLEAR_RESOURCE' && isHeld(step.resource));
}

/** True for tokens on the card, and for the ticks of a countdown, which are kept there too. */
export function isTokenStep({ resource }: FeatureActionStepResponse): boolean {
  return resource === 'TOKEN' || resource === 'COUNTDOWN_TICK';
}

/** An action or reaction roll, which can succeed or fail. */
export function isDualityRoll(step: FeatureActionStepResponse): boolean {
  return step.stepType === 'ROLL' && step.rollType !== 'FLAT';
}

/**
 * True for a damage roll of its own. Dice with neither a type nor a modifier are extra dice for
 * another damage roll, which already has the character's bonuses. A modifier of 0 marks a whole
 * damage roll that prints neither. The button for extra dice says "Bonus damage"; that isn't
 * `damageBonuses`, which those dice don't get.
 */
export function isDamageRoll({ stepType, damage }: FeatureActionStepResponse): boolean {
  return stepType === 'DAMAGE' && (damage?.damageType !== undefined || damage?.modifier !== undefined);
}

/**
 * True when the roll can damage a target, which makes it an attack roll whatever trait it uses. Its
 * damage is the next one in the feature, unless another roll comes first.
 */
export function isAttackRoll(step: FeatureActionStepResponse, { actions }: ActionSource): boolean {
  if (step.rollType === 'ATTACK') return true;
  if (step.rollType === 'REACTION') return false;
  const steps = actions.flatMap(action => action.steps);
  const next = steps.slice(steps.indexOf(step) + 1).find(later => isDualityRoll(later) || isDamageRoll(later));
  return next !== undefined && isDamageRoll(next);
}

/** What the step's printed amount refers to, or null when it is a plain number. */
export function amountMeaning(step: FeatureActionStepResponse): AmountMeaning | null {
  const text = step.amountExpression ?? step.damage?.diceCountExpression;
  return text ? readAmountText(text) : null;
}

/** The least the player can choose: 1, unless the card says otherwise. */
export function leastAmount(step: FeatureActionStepResponse): number {
  const meaning = amountMeaning(step);
  return meaning?.kind === 'any' || meaning?.kind === 'trait' ? (meaning.least ?? 1) : 1;
}

/** The step's amount or number of dice, or null when the player or a roll decides it. */
export function knownAmount(step: FeatureActionStepResponse, source: ActionSource, sheet: ActionSheet): number | null {
  const meaning = amountMeaning(step);
  if (meaning) return meaning.kind === 'cardTokens' ? source.tokens : null;
  return isResourceStep(step) ? (step.amount ?? 1) : (step.damage?.diceCount ?? sheet.proficiency);
}

export interface DicePool {
  readonly type: DiceType;
  readonly count: number;
  readonly modifier: number;
}

export function dicePool(damage: StepDamageResponse, count: number): DicePool {
  return {
    type: damage.diceType.toLowerCase() as DiceType,
    count,
    modifier: damage.modifier ?? modifierPerDie(damage.modifierExpression ?? '') * count,
  };
}

/** The steps of each button, in order. Steps that would do nothing when pressed have no button. */
export function buttonSteps(action: FeatureActionResponse): ButtonSteps[] {
  const buttons: FeatureActionStepResponse[][] = [];
  for (const step of action.steps.filter(hasButton)) {
    const previous = buttons.at(-1);
    if (previous?.length === 1 && takesAmountFrom(previous[0], step)) previous.push(step);
    else buttons.push([step]);
  }
  return buttons;
}

function hasButton(step: FeatureActionStepResponse): boolean {
  if (!step.rendersChip) return false;
  const rolls = step.stepType === 'ROLL' || step.stepType === 'DAMAGE';
  return rolls ? step.roller === 'SELF' : isResourceStep(step);
}

/** True when `step` has no number of its own, only the one the step before it settles. */
function takesAmountFrom(previous: FeatureActionStepResponse, step: FeatureActionStepResponse): boolean {
  switch (amountMeaning(step)?.kind) {
    case 'spent': return isResourceStep(previous) && isPayment(previous) && amountMeaning(previous) !== null;
    case 'rollTotal': return previous.rollType === 'FLAT';
    case 'cardTokens': return amountMeaning(previous)?.kind === 'cardTokens';
    default: return false;
  }
}
