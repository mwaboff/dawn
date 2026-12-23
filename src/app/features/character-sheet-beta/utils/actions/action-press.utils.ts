import { FeatureActionResponse, FeatureActionStepResponse } from '../../../../shared/models/feature-action-api.model';
import { DiceType, RollModifier, RollRequest } from '../../../../shared/models/dice-roller.model';
import { titleCase } from '../../../../shared/utils/text.utils';
import {
  ActionButton,
  ActionPress,
  ActionSheet,
  ActionSource,
  ActionSwitch,
  AttackTrait,
  PressChoice,
  PressQuestionKind,
  SheetUpdate,
} from '../../models/card-action.model';
import {
  amountMeaning,
  dicePool,
  isAttackRoll,
  isDamageRoll,
  isDualityRoll,
  isPayment,
  isResourceStep,
  knownAmount,
  leastAmount,
} from './action-steps.utils';
import { savedState, stateUpdate, tokensUpdate } from './action-state.utils';
import { benefitsUpdate } from './one-time-choice.utils';
import { PoolLevels, levelsOf, pay, restore } from './pool.utils';

/** What to ask before the press is carried out, or null when everything is answered. */
export function openQuestion({ button, choice }: ActionPress): PressQuestionKind | null {
  if (button.benefits && !choice.benefits) return 'benefits';
  if (button.question && choice.amount === undefined) return 'amount';
  if (!choice.attackTrait && rollDifferently(button.attackTraits)) return 'attack';
  if (button.needsHitPoint && !choice.hitPointAllowed) return 'hitPoint';
  return null;
}

function rollDifferently([first, ...others]: readonly AttackTrait[]): boolean {
  const total = ({ bonuses }: AttackTrait) => bonuses.reduce((sum, { value }) => sum + value, 0);
  return others.some(other => other.trait !== first.trait || total(other) !== total(first));
}

/** What pressing the button rolls, or null when it rolls nothing. */
export function rollRequest(
  button: ActionButton,
  source: ActionSource,
  sheet: ActionSheet,
  choice: PressChoice = {},
): RollRequest | null {
  const [step] = button.steps;
  if (isDualityRoll(step)) return dualityRollRequest(button, source, sheet, choice);

  const meaning = amountMeaning(step);
  if (meaning?.kind === 'dice') {
    return {
      dice: [meaning.dice],
      includeDuality: false,
      showDice: true,
      autoRoll: true,
      label: `${source.name} Roll`,
    };
  }
  const rolled = button.steps.find(({ damage }) => damage);
  return rolled ? diceRollRequest(rolled, amountOf(rolled, button, source, sheet, choice), source, sheet) : null;
}

/** The die to picture on the button, or null when it rolls nothing. */
export function dieRolled(button: ActionButton, source: ActionSource, sheet: ActionSheet): DiceType | null {
  const request = rollRequest(button, source, sheet);
  if (!request) return null;
  return request.includeDuality ? 'd12' : request.dice[0].type;
}

function dualityRollRequest(
  { steps: [step], attackTraits }: ActionButton,
  source: ActionSource,
  sheet: ActionSheet,
  choice: PressChoice,
): RollRequest {
  const attack = choice.attackTrait ?? attackTraits[0];
  const trait = attack?.trait ?? step.trait;
  const modifier: RollModifier = trait
    ? { label: titleCase(trait), value: sheet.traits[trait] }
    : { label: 'Spellcast', value: sheet.spellcastTrait ?? 0 };
  return {
    dice: [],
    includeDuality: true,
    modifiers: [modifier, ...(attack?.bonuses ?? []), ...(isAttackRoll(step, source) ? sheet.attackBonuses : [])],
    advantage: choice.advantage,
    reaction: step.rollType === 'REACTION',
    autoRoll: true,
    label: `${source.name} ${dualityRollName(step)}${step.difficulty ? ` (${step.difficulty})` : ''}`,
  };
}

function dualityRollName({ rollType, trait }: FeatureActionStepResponse): string {
  return `${titleCase(rollType === 'TRAIT' ? trait : rollType)} Roll`;
}

function diceRollRequest(
  step: FeatureActionStepResponse,
  amount: number,
  source: ActionSource,
  sheet: ActionSheet,
): RollRequest {
  const { type, count, modifier } = dicePool(step.damage!, amount);
  const damageType = step.damage!.damageType;
  return {
    dice: [{ type, count }],
    includeDuality: false,
    modifiers: [
      ...(modifier ? [{ label: source.name, value: modifier }] : []),
      ...(isDamageRoll(step) ? sheet.damageBonuses : []),
    ],
    takeHighest: step.aggregation === 'MAX',
    showDice: true,
    // An either/or type is the player's to name, so the tray names neither.
    damageType: damageType === 'PHYSICAL_AND_MAGIC' ? undefined : damageType,
    autoRoll: true,
    label: `${source.name} ${step.stepType === 'DAMAGE' ? 'Damage' : 'Roll'}`,
  };
}

/** What pressing the button changes on the sheet, ready to save. */
export function pressUpdate(
  button: ActionButton,
  source: ActionSource,
  sheet: ActionSheet,
  choice: PressChoice = {},
): SheetUpdate {
  if (choice.benefits) return benefitsUpdate(button.action, source, choice.benefits);

  const before = levelsOf(source, sheet);
  const after = button.steps.filter(isResourceStep).reduce((levels, step) => {
    const amount = amountOf(step, button, source, sheet, choice);
    return (isPayment(step) ? pay : restore)(levels, step.resource, amount, sheet);
  }, before);
  return {
    ...levelsUpdate(before, after, source),
    ...useUpdate(button.action, source, button.marksUse, button.switchesOn ? true : undefined),
  };
}

/** What flipping an effect's On/Off switch changes. */
export function switchUpdate(
  action: FeatureActionResponse,
  { marksUse }: ActionSwitch,
  source: ActionSource,
  on: boolean,
): SheetUpdate {
  return useUpdate(action, source, on && marksUse, on);
}

function useUpdate(
  action: FeatureActionResponse,
  source: ActionSource,
  marksUse: boolean,
  active?: boolean,
): SheetUpdate {
  const { used } = savedState(action, source);
  return stateUpdate(action, source, {
    ...(marksUse && { used: Math.min(action.usesMax ?? 0, used + 1) }),
    ...(active !== undefined && { active }),
  });
}

/** The step's own number, or the one the player or the dice settled. */
function amountOf(
  step: FeatureActionStepResponse,
  button: ActionButton,
  source: ActionSource,
  sheet: ActionSheet,
  choice: PressChoice,
): number {
  return knownAmount(step, source, sheet)
    ?? (button.needsRollTotal ? (choice.rollTotal ?? 0) : (choice.amount ?? leastAmount(step)));
}

/** Only the values that moved. Restating the others could overwrite something saved meanwhile. */
function levelsUpdate(before: PoolLevels, after: PoolLevels, source: ActionSource): SheetUpdate {
  const { tokens, ...resources } = after;
  const moved = Object.entries(resources).filter(([key, value]) => before[key as keyof PoolLevels] !== value);
  return {
    ...Object.fromEntries(moved),
    ...(tokens !== before.tokens && tokensUpdate(source, tokens)),
  };
}
