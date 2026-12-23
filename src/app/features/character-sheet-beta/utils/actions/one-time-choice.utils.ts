import { FeatureActionResponse, FeatureActionStepResponse } from '../../../../shared/models/feature-action-api.model';
import { titleCase } from '../../../../shared/utils/text.utils';
import {
  ActionSheet,
  ActionSource,
  BenefitOption,
  BenefitQuestion,
  CardBonus,
  ChosenBenefits,
  SheetUpdate,
} from '../../models/card-action.model';
import { countsOnSheet } from './sheet-stats.utils';

/** The only kind of step a one-time choice offers: it adds a set number to a stat. */
type BenefitStep = FeatureActionStepResponse & { modifier: { value: number } };

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four'];

export function isOneTimeChoice({ actionType }: FeatureActionResponse): boolean {
  return actionType === 'ONE_TIME_CHOICE';
}

/** The source with only its one-time choices, which a card keeps offering in the vault. */
export function withOnlyChoices(source: ActionSource): ActionSource {
  return { ...source, actions: source.actions.filter(isOneTimeChoice) };
}

/**
 * What is saved, in the card's order. Leaves out options that an admin edit has since removed, and
 * more Experiences than the options raise, which the server accepts.
 */
export function chosenBenefits(action: FeatureActionResponse, source: ActionSource): ChosenBenefits {
  const saved = source.states.find(state => state.actionId === action.id);
  const options = optionKeys(action).filter(option => saved?.chosenOptions?.includes(option));
  return { options, experienceIds: (saved?.experienceIds ?? []).slice(0, experiencesRaised(action, options)) };
}

/** True until the choice is made, and again when an Experience it raised is gone. */
export function hasOpenChoice(source: ActionSource): boolean {
  return source.actions.filter(isOneTimeChoice).some(action => {
    const chosen = chosenBenefits(action, source);
    return chosen.options.length === 0 || missingExperiences(action, chosen) > 0;
  });
}

/** What the player picked once and keeps for as long as the character has the card, vaulted or not. */
export function chosenBonuses(owned: readonly ActionSource[]): CardBonus[] {
  return owned.flatMap(source => source.actions.filter(isOneTimeChoice).flatMap(action => {
    const { options, experienceIds } = chosenBenefits(action, source);
    const bonuses = options
      .flatMap(option => stepsOf(action, option))
      .filter(({ modifier }) => countsOnSheet(modifier, action))
      .map(({ modifier: { target, operation, value } }) => ({ target, operation, value, sourceName: source.name }));
    // Each step for an Experience raises the next one picked.
    const forExperiences = bonuses.filter(isForExperience);
    return bonuses.map(bonus =>
      isForExperience(bonus) ? { ...bonus, experienceId: experienceIds[forExperiences.indexOf(bonus)] } : bonus);
  }));
}

export function benefitQuestion(
  action: FeatureActionResponse,
  source: ActionSource,
  { experiences }: ActionSheet,
): BenefitQuestion {
  return {
    picks: action.steps.find(step => step.choicePicks)?.choicePicks ?? 1,
    options: optionKeys(action).map(key => toOption(key, stepsOf(action, key))),
    experiences,
    chosen: chosenBenefits(action, source),
  };
}

export function choiceButtonText(action: FeatureActionResponse, { picks, chosen }: BenefitQuestion): string {
  if (chosen.options.length === 0) return picks === 1 ? 'Choose a benefit…' : `Choose ${picks} benefits…`;
  return missingExperiences(action, chosen) > 0 ? 'Choose an Experience…' : 'Change…';
}

/** What the player picked, such as "+1 Stress slot, +3 to Sailor", or null while the choice is open. */
export function chosenBenefitsText(action: FeatureActionResponse, { chosen, experiences }: BenefitQuestion): string | null {
  const raised = experiences.filter(({ id }) => chosen.experienceIds.includes(id)).map(({ description }) => description);
  const missing = missingExperiences(action, chosen);
  if (missing > 0) raised.push(experiencesText(missing, raised.length > 0 ? ' more' : ''));
  const texts = chosen.options.map(key => benefitText(stepsOf(action, key), raised.join(' and ')));
  return texts.join(', ') || null;
}

export function benefitsUpdate(
  action: FeatureActionResponse,
  source: ActionSource,
  { options, experienceIds }: ChosenBenefits,
): SheetUpdate {
  return {
    featureActionStates: [{
      cardId: source.cardId,
      actionId: action.id,
      chosenOptions: [...options],
      experienceIds: [...experienceIds],
    }],
  };
}

function toOption(key: string, steps: readonly BenefitStep[]): BenefitOption {
  const forExperiences = steps.filter(({ modifier }) => isForExperience(modifier));
  const experienceCount = forExperiences.length;
  return {
    key,
    text: benefitText(steps, experiencesText(experienceCount)),
    experienceCount,
    experienceBonus: forExperiences[0]?.modifier.value ?? 0,
  };
}

function experiencesText(count: number, more = ''): string {
  return `${NUMBER_WORDS[count]}${more} ${count === 1 ? 'Experience' : 'Experiences'}`;
}

/** @param experiences what to call the Experiences it raises */
function benefitText(steps: readonly BenefitStep[], experiences: string): string {
  const raisesBothThresholds = ['MAJOR_DAMAGE_THRESHOLD', 'SEVERE_DAMAGE_THRESHOLD']
    .every(threshold => steps.some(({ modifier }) => modifier.target === threshold && modifier.value === steps[0].modifier.value));
  const texts = steps.map(({ modifier: { target, value } }) => {
    const amount = value > 0 ? `+${value}` : `${value}`;
    if (raisesBothThresholds && target.endsWith('_DAMAGE_THRESHOLD')) return `${amount} to both damage thresholds`;
    const slot = Math.abs(value) === 1 ? 'slot' : 'slots';
    switch (target) {
      case 'STRESS_MAX': return `${amount} Stress ${slot}`;
      case 'HIT_POINT_MAX': return `${amount} Hit Point ${slot}`;
      case 'BONUS_EXPERIENCE_MODIFIER': return `${amount} to ${experiences}`;
      default: return `${amount} ${titleCase(target)}`;
    }
  });
  // Steps that raise two Experiences or both thresholds read the same, and need saying once.
  return [...new Set(texts)].join(' and ');
}

function optionKeys({ steps }: FeatureActionResponse): string[] {
  return [...new Set(steps.filter(isBenefit).flatMap(({ choiceOption }) => choiceOption ?? []))];
}

function stepsOf({ steps }: FeatureActionResponse, option: string): BenefitStep[] {
  return steps.filter(isBenefit).filter(({ choiceOption }) => choiceOption === option);
}

/** A one-time choice can only offer steps that add a set number. */
export function isBenefit(step: FeatureActionStepResponse): step is BenefitStep {
  return step.modifier?.value !== undefined && step.modifier.operation === 'ADD';
}

/** How many Experiences the options raise together. */
function experiencesRaised(action: FeatureActionResponse, options: readonly string[]): number {
  return options.flatMap(option => stepsOf(action, option)).filter(({ modifier }) => isForExperience(modifier)).length;
}

function missingExperiences(action: FeatureActionResponse, { options, experienceIds }: ChosenBenefits): number {
  return experiencesRaised(action, options) - experienceIds.length;
}

function isForExperience({ target }: { target: string }): boolean {
  return target === 'BONUS_EXPERIENCE_MODIFIER';
}
