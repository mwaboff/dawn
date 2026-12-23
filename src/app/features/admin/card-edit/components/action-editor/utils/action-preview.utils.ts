import {
  AdminActionStep,
  AdminFeatureAction,
  FeatureActionResponse,
  FeatureActionStepResponse,
  StepModifierConditionResponse,
  StepModifierResponse,
} from '../../../../../../shared/models/feature-action-api.model';
import { titleCase } from '../../../../../../shared/utils/text.utils';
import { ActionSheet, ActionSource } from '../../../../../character-sheet-beta/models/card-action.model';
import { isDamageRoll } from '../../../../../character-sheet-beta/utils/actions/action-steps.utils';
import { actionGroups } from '../../../../../character-sheet-beta/utils/actions/action-buttons.utils';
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
  attackBonuses: [],
  damageBonuses: [],
  loadoutDomains: [],
  vaultDomains: [],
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
      group?.choiceOpen && 'Asks for the one-time choice',
      gate && `Needs ${gate.minCount ?? '?'} ${gate.domain} cards equipped`,
      ...finished.map(step => bonusText(step, action)),
    ].filter(note => !!note) as string[],
    steps: steps.map(step => {
      if (!complete[step.id]) return 'Not finished';
      const button = buttons.find(({ steps: own }) => own.some(({ id }) => id === step.id));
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

function statResult(step: FeatureActionStepResponse, action: AdminFeatureAction): string {
  if (action.actionType === 'ONE_TIME_CHOICE') return `To choose: ${modifierText(step.modifier!)}`;
  if (step.payer !== 'SELF') return 'Not on the sheet: it isn\'t the player\'s stat';
  if (!isStanding(action)) return 'Not on the sheet: only a switched or always-on effect changes stats';
  return bonusText(step, action) ?? 'Shown as a tag';
}

function withoutButton(step: AdminActionStep): string {
  const isRoll = step.stepType === 'ROLL' || step.stepType === 'DAMAGE';
  const isOthers = step.rendersChip && (isRoll ? step.roller : step.payer ?? 'SELF') !== 'SELF';
  return isOthers ? 'No button: the player doesn\'t do this' : 'No button';
}

/** The stat change the sheet makes on its own, or null when it makes none. */
function bonusText(step: FeatureActionStepResponse, action: AdminFeatureAction): string | null {
  if (!step.modifier || step.payer !== 'SELF' || step.modifier.target === 'ADVANTAGE' || !isStanding(action)) {
    return null;
  }
  return modifierText(step.modifier);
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
