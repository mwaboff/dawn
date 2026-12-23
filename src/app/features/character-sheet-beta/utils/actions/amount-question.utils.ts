import { FeatureActionStepResponse } from '../../../../shared/models/feature-action-api.model';
import { ActionSheet, ActionSource, AmountQuestion } from '../../models/card-action.model';
import { ButtonSteps, amountMeaning, isPayment, isResourceStep, leastAmount } from './action-steps.utils';
import { availableText, confirmText } from './action-text.utils';
import { AmountMeaning } from './amount-text.utils';
import { countDomain } from './loadout.utils';
import { isHeld, levelsOf, payable, restorable } from './pool.utils';

/** The highest number offered when nothing on the sheet limits it. No card needs more. */
const MOST_OFFERED = 12;

/** The number to ask for before a press, or null when there is nothing to ask or to choose from. */
export function amountQuestion(steps: ButtonSteps, source: ActionSource, sheet: ActionSheet): AmountQuestion | null {
  const [step] = steps;
  const meaning = askedMeaning(step);
  const min = leastAmount(step);
  const max = mostToChoose(step, source, sheet);
  if (!meaning || max === null || max < min) return null;

  const value = referredValue(meaning, source, sheet);
  return {
    min,
    max,
    suggested: Math.min(max, Math.max(min, value ?? min)),
    available: availableText(step, meaning, value, amountHeld(step, source, sheet)),
    confirmLabel: amount => confirmText(steps, amount),
  };
}

/** The highest number the player can choose, or null when the step doesn't ask for one. */
export function mostToChoose(
  step: FeatureActionStepResponse,
  source: ActionSource,
  sheet: ActionSheet,
): number | null {
  const meaning = askedMeaning(step);
  if (!meaning) return null;
  if (comesToNothingText(step, source, sheet)) return 0;

  const value = referredValue(meaning, source, sheet);
  const unlimited = Math.max(MOST_OFFERED, value ?? 0);
  if (!isResourceStep(step)) return unlimited;

  const levels = levelsOf(source, sheet);
  if (isPayment(step)) {
    const limit = meaning.kind === 'any' ? meaning.limit : undefined;
    return Math.min(payable(step.resource, levels, sheet), limit ?? Infinity);
  }
  // "Up to your Spellcast trait" is how many the card may hold, not how many to add.
  if (meaning.kind === 'trait' && meaning.upTo && value !== null) return Math.max(0, value - source.tokens);
  return Math.min(unlimited, restorable(step.resource, levels, sheet));
}

/** Why the amount comes to nothing, such as a trait of 0, or null when it doesn't. */
export function comesToNothingText(
  step: FeatureActionStepResponse,
  source: ActionSource,
  sheet: ActionSheet,
): string | null {
  const meaning = askedMeaning(step);
  if (meaning?.kind !== 'domainCards' && (meaning?.kind !== 'trait' || meaning.least)) return null;
  const value = referredValue(meaning, source, sheet);
  return value !== null && value < 1 ? availableText(step, meaning, value, 0) : null;
}

/** What the printed amount means, if the player is the one who settles it. */
function askedMeaning(step: FeatureActionStepResponse): AmountMeaning | null {
  const meaning = amountMeaning(step);
  return meaning?.kind === 'dice' || meaning?.kind === 'cardTokens' ? null : meaning;
}

/** The number a printed amount refers to, or null when the sheet doesn't know it. */
function referredValue(meaning: AmountMeaning, source: ActionSource, sheet: ActionSheet): number | null {
  switch (meaning.kind) {
    case 'trait': return meaning.trait === 'SPELLCAST' ? sheet.spellcastTrait : sheet.traits[meaning.trait];
    case 'domainCards': return countDomain(meaning.domain, [...sheet.loadoutDomains, ...sheet.vaultDomains]);
    case 'spent': return source.lastAmount ?? null;
    default: return null;
  }
}

/** What the character has: Hope, tokens, free slots to mark, or marked slots to clear. */
function amountHeld(step: FeatureActionStepResponse, source: ActionSource, sheet: ActionSheet): number {
  if (!isResourceStep(step)) return 0;
  const count = isPayment(step) || isHeld(step.resource) ? payable : restorable;
  return count(step.resource, levelsOf(source, sheet), sheet);
}
