import { FeatureActionResponse } from '../../../../shared/models/feature-action-api.model';
import { AdvantageState } from '../../../../shared/models/dice-roller.model';
import {
  ActionButton,
  ActionGroup,
  ActionSheet,
  ActionSource,
  ActionSwitch,
  ActionUses,
  AttackTrait,
} from '../../models/card-action.model';
import {
  ButtonSteps,
  ResourceStep,
  amountMeaning,
  buttonSteps,
  isDualityRoll,
  isPayment,
  isResourceStep,
  knownAmount,
  leastAmount,
} from './action-steps.utils';
import { buttonText, needsText, nothingToRestoreText, usedUpText, usesText } from './action-text.utils';
import { amountQuestion, comesToNothingText, mostToChoose } from './amount-question.utils';
import { isInEffect, isUsedUp, savedState, tracksTokens } from './action-state.utils';
import { loadoutMet, missingLoadoutText } from './loadout.utils';
import { benefitQuestion, choiceButtonText, chosenBenefitsText, isOneTimeChoice } from './one-time-choice.utils';
import { levelsOf, payable, restorable } from './pool.utils';

/** What to draw for a feature, one group per action. Actions with nothing to show are left out. */
export function actionGroups(source: ActionSource, sheet: ActionSheet): ActionGroup[] {
  return source.actions
    .filter(action => loadoutMet(action, sheet))
    .map(action => toGroup(action, source, sheet))
    .filter(group => group.buttons.length > 0 || group.uses || group.switch || group.advantage);
}

/** The groups to draw for whoever is looking. Someone who doesn't own the sheet is only offered the rolls. */
export function shownGroups(source: ActionSource, sheet: ActionSheet, canEdit: boolean): ActionGroup[] {
  const groups = actionGroups(source, sheet);
  if (canEdit) return groups;
  return groups
    .map(group => ({
      ...group,
      buttons: group.buttons.filter(({ kind }) => kind === 'roll' || kind === 'damage'),
      uses: null,
      switch: null,
      advantage: null,
    }))
    .filter(group => group.buttons.length > 0);
}

/** False when the card has nothing to add below its text for this feature. */
export function hasControls(source: ActionSource, sheet: ActionSheet, canEdit: boolean): boolean {
  return shownGroups(source, sheet, canEdit).length > 0
    || (canEdit && (tracksTokens(source) || missingLoadoutText(source, sheet) !== null));
}

function toGroup(action: FeatureActionResponse, source: ActionSource, sheet: ActionSheet): ActionGroup {
  if (isOneTimeChoice(action)) return toChoiceGroup(action, source, sheet);
  const buttons = buttonSteps(action);
  return {
    action,
    label: action.label ?? null,
    buttons: buttons.map((_, index) => toButton(action, buttons, index, source, sheet)),
    uses: toUses(action, source),
    switch: hasSwitch(action) ? toSwitch(action, buttons, source) : null,
    advantage: isInEffect(action, source) ? advantageOf(action) : null,
  };
}

/** What was chosen, and a button to choose or correct it. */
function toChoiceGroup(action: FeatureActionResponse, source: ActionSource, sheet: ActionSheet): ActionGroup {
  const benefits = benefitQuestion(action, source, sheet);
  const button: ActionButton = {
    action,
    steps: action.steps,
    kind: 'choice',
    text: choiceButtonText(action, benefits),
    orBefore: false,
    blocked: null,
    benefits,
    question: null,
    attackTraits: [],
    allowsAdvantage: false,
    needsHitPoint: false,
    needsRollTotal: false,
    marksUse: false,
    switchesOn: false,
  };
  return { action, label: chosenBenefitsText(action, benefits), buttons: [button], uses: null, switch: null, advantage: null };
}

function toUses(action: FeatureActionResponse, source: ActionSource): ActionUses | null {
  if (action.usesMax === undefined) return null;
  return {
    used: savedState(action, source).used,
    max: action.usesMax,
    label: usesText(action.usesMax, action.resetCadence),
  };
}

/** A toggle that only places tokens has nothing to switch: the tokens show its state. */
function hasSwitch(action: FeatureActionResponse): boolean {
  return action.actionType === 'TOGGLE'
    && !action.steps.every(step => step.stepType === 'GAIN_RESOURCE' && step.resource === 'TOKEN');
}

function toSwitch(action: FeatureActionResponse, buttons: ButtonSteps[], source: ActionSource): ActionSwitch {
  const marksUse = action.usesMax !== undefined && !buttons.some((_, index) => marksUseAt(action, buttons, index));
  const on = savedState(action, source).active;
  return {
    on,
    blocked: !on && marksUse && isUsedUp(action, source) ? usedUpText(action.resetCadence) : null,
    marksUse,
  };
}

function advantageOf(action: FeatureActionResponse): AdvantageState | null {
  const total = action.steps
    .filter(step => step.modifier?.target === 'ADVANTAGE')
    .reduce((sum, step) => sum + (step.modifier?.value ?? 0), 0);
  if (total === 0) return null;
  return total > 0 ? 'advantage' : 'disadvantage';
}

function toButton(
  action: FeatureActionResponse,
  buttons: ButtonSteps[],
  index: number,
  source: ActionSource,
  sheet: ActionSheet,
): ActionButton {
  const steps = buttons[index];
  const [step, next] = steps;
  const change = steps.find(isResourceStep);
  const marksUse = marksUseAt(action, buttons, index);
  const needsUse = marksUse || opensAt(buttons, 0, index);
  const usedUp = needsUse && isUsedUp(action, source) ? usedUpText(action.resetCadence) : null;
  return {
    action,
    steps,
    kind: buttonKind(steps),
    text: buttonText(steps, source, sheet),
    orBefore: index > 0 && isOtherOption(buttons[index - 1], steps),
    blocked: usedUp ?? comesToNothingText(step, source, sheet) ?? (change ? blockedText(change, source, sheet) : null),
    benefits: null,
    question: amountQuestion(steps, source, sheet),
    attackTraits: step.rollType === 'ATTACK' ? attackTraitsFor(source, sheet) : [],
    allowsAdvantage: isDualityRoll(step),
    needsHitPoint: change !== undefined && needsHitPoint(change, source, sheet),
    needsRollTotal: amountMeaning(step)?.kind === 'dice'
      || (next !== undefined && amountMeaning(next)?.kind === 'rollTotal'),
    marksUse,
    switchesOn: hasSwitch(action) && !isDualityRoll(step),
  };
}

/** A step doesn't say which weapon it uses, so this reads it in the card's own words. */
function attackTraitsFor({ description }: ActionSource, sheet: ActionSheet): readonly AttackTrait[] {
  return /\bwith your primary weapon\b/i.test(description) ? sheet.primaryAttackTraits : sheet.attackTraits;
}

function buttonKind(steps: ButtonSteps): ActionButton['kind'] {
  const change = steps.find(isResourceStep);
  if (change) return isPayment(change) ? 'cost' : 'gain';
  return steps[0].stepType === 'DAMAGE' ? 'damage' : 'roll';
}

/** True when the two buttons are different options of the same choice. */
function isOtherOption([a]: ButtonSteps, [b]: ButtonSteps): boolean {
  return b.choiceGroup !== undefined && a.choiceGroup === b.choiceGroup && a.choiceOption !== b.choiceOption;
}

/** True for the button at `start` and, if that opens a choice, for the first button of each other option. */
function opensAt(buttons: ButtonSteps[], start: number, index: number): boolean {
  if (index <= start) return index === start;
  return isOtherOption(buttons[start], buttons[index]) && isOtherOption(buttons[index - 1], buttons[index]);
}

/**
 * A limited use is spent by the action's first button. When only a success or a failure spends it,
 * the roll can't know that yet, so the first button after the roll spends it instead.
 */
function marksUseAt(action: FeatureActionResponse, buttons: ButtonSteps[], index: number): boolean {
  if (action.usesMax === undefined) return false;
  const roll = action.consumesUseOn ? buttons.findIndex(([step]) => isDualityRoll(step)) : -1;
  return opensAt(buttons, roll + 1, index);
}

/** The least a press takes. Spending every token on a card takes at least 1. */
function leastNeeded(step: ResourceStep, source: ActionSource, sheet: ActionSheet): number {
  return Math.max(1, knownAmount(step, source, sheet) ?? leastAmount(step));
}

function needsHitPoint(step: ResourceStep, source: ActionSource, sheet: ActionSheet): boolean {
  return step.resource === 'STRESS' && isPayment(step)
    && payable('STRESS', levelsOf(source, sheet), sheet) < leastNeeded(step, source, sheet);
}

/** Why the character can't pay, or has nothing to gain or clear. */
function blockedText(step: ResourceStep, source: ActionSource, sheet: ActionSheet): string | null {
  const levels = levelsOf(source, sheet);
  if (!isPayment(step)) {
    const isFull = restorable(step.resource, levels, sheet) === 0 || mostToChoose(step, source, sheet) === 0;
    return isFull ? nothingToRestoreText(step.resource, source.tokens) : null;
  }
  if (needsHitPoint(step, source, sheet)) {
    return payable('HIT_POINT', levels, sheet) > 0 ? null : 'No free Stress or HP';
  }
  const needed = leastNeeded(step, source, sheet);
  return payable(step.resource, levels, sheet) < needed ? needsText(needed, step.resource) : null;
}
