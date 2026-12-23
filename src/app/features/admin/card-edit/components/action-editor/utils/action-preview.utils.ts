import {
  AdminActionStep,
  AdminFeatureAction,
  FeatureActionResponse,
  FeatureActionStepResponse,
  StepModifierConditionResponse,
  StepModifierResponse,
} from '../../../../../../shared/models/feature-action-api.model';
import { titleCase } from '../../../../../../shared/utils/text.utils';
import { ActionSheet, ActionSource, BenefitQuestion } from '../../../../../character-sheet-beta/models/card-action.model';
import { isDamageRoll } from '../../../../../character-sheet-beta/utils/actions/action-steps.utils';
import { actionGroups } from '../../../../../character-sheet-beta/utils/actions/action-buttons.utils';
import { countsOnSheet } from '../../../../../character-sheet-beta/utils/actions/sheet-stats.utils';
import { STAT_LABELS } from '../schema/step-schemas';

export interface PreviewButton {
  readonly text: string;
  /** An alternative to the button before it. */
  readonly orBefore: boolean;
}

/** What players get from an action, in the words the sheet uses. */
export interface ActionPreview {
  readonly buttons: readonly PreviewButton[];
  /** What else the sheet shows or does, such as "Once per rest". */
  readonly notes: readonly string[];
  /** What comes of each step, in order. */
  readonly steps: readonly string[];
}

const ACTION_ID = 1;

/** The character the buttons are worded for. Only Proficiency shows, as the number of dice. */
const EXAMPLE_SHEET: ActionSheet = {
  hopeMarked: 6,
  hopeMax: 6,
  stressMarked: 3,
  stressMax: 6,
  hitPointMarked: 3,
  hitPointMax: 6,
  armorMarked: 1,
  armorMax: 3,
  armorEquipped: true,
  proficiency: 2,
  traits: { AGILITY: 2, STRENGTH: 2, FINESSE: 2, INSTINCT: 2, PRESENCE: 2, KNOWLEDGE: 2 },
  spellcastTrait: 2,
  attackTraits: [],
  primaryAttackTraits: [],
  attackBonuses: [],
  damageBonuses: [],
  loadoutDomains: [],
  vaultDomains: [],
  experiences: [],
};

/** @param complete whether each step is filled in far enough to be worded */
export function previewAction(action: AdminFeatureAction, complete: readonly boolean[]): ActionPreview {
  const steps = action.steps.map((step, index) => ({ ...step, id: index }));
  const finished = steps.filter(({ id }) => complete[id]);
  const gate = action.synergyGate;
  // Without the cards it needs, an action has no buttons to show.
  const response = { ...action, id: ACTION_ID, synergyGate: undefined, steps: finished } as FeatureActionResponse;
  const source: ActionSource = {
    cardId: 1,
    name: '',
    // Only decides which weapon an attack offers, and the preview doesn't show that.
    description: '',
    actions: [response],
    states: [{ cardId: 1, actionId: ACTION_ID, used: 0, active: true }],
    tokens: 2,
  };
  const group = actionGroups(source, EXAMPLE_SHEET).at(0);
  const buttons = group?.buttons ?? [];
  return {
    buttons: buttons.map(({ text, orBefore }) => ({ text, orBefore })),
    notes: [
      group?.uses?.label,
      group?.switch && 'On/off switch',
      group?.advantage && titleCase(group.advantage),
      gate && `Needs ${gate.minCount ?? '?'} ${gate.domain} cards equipped`,
      ...finished.map(step => bonusText(step, action)),
    ].filter(note => !!note) as string[],
    steps: steps.map(step => {
      if (!complete[step.id]) return 'Not finished';
      const button = buttons.find(({ steps: own }) => own.some(({ id }) => id === step.id));
      if (button?.benefits) return benefitResult(step, action, button.benefits);
      if (button) {
        const place = button.steps[0].id === step.id ? `Button: ${button.text}` : 'On the button above';
        return place + diceNote(step);
      }
      return step.stepType === 'MODIFY_STAT' ? statResult(step, action) : withoutButton(step);
    }),
  };
}

/** The sheet adds the character's damage bonuses to a damage roll of its own, but not to extra dice. */
function diceNote(step: FeatureActionStepResponse): string {
  return step.stepType === 'DAMAGE' && !isDamageRoll(step)
    ? ', as extra dice for another damage roll. For a roll of its own, choose a damage type or set a bonus of 0.'
    : '';
}

/** Said of a bonus that the sheet doesn't count, such as one to Gold. */
const BY_HAND = 'Not on the sheet: players do this themselves';

/** The sheet offers a one-time choice by option, and only steps that add a set number. */
function benefitResult(step: FeatureActionStepResponse, action: AdminFeatureAction, { options }: BenefitQuestion): string {
  if (step.stepType !== 'MODIFY_STAT') return withoutButton(step);
  if (step.modifier?.value === undefined || step.modifier.operation !== 'ADD') {
    return 'Not offered: a one-time choice can only add a set number';
  }
  const option = options.find(({ key }) => key === step.choiceOption);
  if (!option) return 'Not offered: under "Choice between steps", name the option it belongs to';
  const result = `To choose: ${option.text}`;
  return countsOnSheet(step.modifier, action) ? result : `${result}. ${BY_HAND}`;
}

function statResult(step: FeatureActionStepResponse, action: AdminFeatureAction): string {
  if (step.payer !== 'SELF') return 'Not on the sheet: it isn\'t the player\'s stat';
  if (!isStanding(action)) return 'Not on the sheet: only a switched or always-on effect changes stats';
  if (step.modifier?.target === 'ADVANTAGE') return 'Shown as a tag';
  return bonusText(step, action) ?? BY_HAND;
}

function withoutButton(step: AdminActionStep): string {
  const isRoll = step.stepType === 'ROLL' || step.stepType === 'DAMAGE';
  const isOthers = step.rendersChip && (isRoll ? step.roller : step.payer ?? 'SELF') !== 'SELF';
  return isOthers ? 'No button: the player doesn\'t do this' : 'No button';
}

/** The stat change the sheet makes on its own, or null when it makes none. */
function bonusText({ modifier, payer }: FeatureActionStepResponse, action: AdminFeatureAction): string | null {
  if (!modifier || payer !== 'SELF' || !isStanding(action) || !countsOnSheet(modifier, action)) return null;
  return modifierText(modifier);
}

function isStanding({ actionType }: AdminFeatureAction): boolean {
  return actionType === 'PASSIVE' || actionType === 'TOGGLE';
}

const VALUE_SOURCES: Readonly<Record<NonNullable<StepModifierResponse['valueSource']>, string>> = {
  HALF_AGILITY: 'half of Agility',
  SPELLCAST_TRAIT: 'the Spellcast trait',
  PROFICIENCY: 'Proficiency',
  STRESS_MARKED: 'marked Stress',
};

function modifierText({ target, operation, value, valueSource, condition }: StepModifierResponse): string {
  const stat = STAT_LABELS[target] ?? titleCase(target);
  const amount = valueSource ? VALUE_SOURCES[valueSource] : String(value);
  const only = condition ? conditionText(condition) : '';
  switch (operation) {
    case 'SET': return `${stat} becomes ${amount}${only}`;
    case 'MULTIPLY': return `${stat} times ${amount}${only}`;
    case 'ADD': return `${valueSource || value! < 0 ? '' : '+'}${amount} ${valueSource ? 'added to' : 'to'} ${stat}${only}`;
  }
}

const COMPARATORS: Readonly<Record<StepModifierConditionResponse['comparator'], string>> = {
  EQ: 'exactly',
  NEQ: 'any number but',
  LT: 'less than',
  LTE: 'at most',
  GT: 'more than',
  GTE: 'at least',
};

function conditionText({ stat, comparator, value }: StepModifierConditionResponse): string {
  const amount = `${COMPARATORS[comparator]} ${value}`;
  switch (stat) {
    case 'EQUIPPED_ARMOR':
      if (comparator === 'EQ' && value === 1) return ' while wearing armor';
      if (comparator === 'EQ' && value === 0) return ' while not wearing armor';
      return ` with ${amount} equipped armor`;
    case 'STRESS_UNMARKED': return ` with ${amount} free Stress`;
    case 'HIT_POINTS_UNMARKED': return ` with ${amount} free Hit Points`;
    case 'HOPE': return ` with ${amount} Hope`;
  }
}
