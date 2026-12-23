import { setServerError } from '../../../../../../shared/components/entity-form/entity-form.utils';
import { ActionDraft } from './action-draft';

const PATH = /^actions\[(\d+)\](?:\.steps\[(\d+)\])?(?:\.materials\[(\d+)\])?\.?(.*)$/;

/** The server names a rule between fields after the field it belongs beside. */
const RULE = /(Exclusive|Capped|Allowed)$/;

/** Shown only for an action with a limit, so without one their errors belong beside "How often". */
const LIMIT_FIELDS = ['usesMax', 'resetCadence', 'consumesUseOn'];

/** The rules the server words with field names the admin doesn't know. */
const PLAIN: Readonly<Record<string, string>> = {
  steps: 'Add at least one step.',
  usesMaxExclusive: 'Give the limit as a number or in words, not both.',
  resetCadenceCapped: 'A limit needs both a number of uses and when they come back.',
  consumesUseOnCapped: 'Only an action with a limit can have this.',
  endsOnAllowed: 'Only a rest, a long rest or a new session can end it.',
  amountExclusive: 'Give the amount as a number or in words, not both.',
  choicePicksExclusive: 'Give the number of options as a number or in words, not both.',
  rangeAllowed: 'This range can\'t be used here.',
  'damage.diceCountExclusive': 'Give the number of dice as a number or in words, not both.',
  'damage.modifierExclusive': 'Give the bonus as a number or in words, not both.',
  'modifier.valueExclusive': 'Choose one: a set number, or a number from the character.',
};

/**
 * Shows each of the server's errors beside its field, opening the rows that hide it.
 *
 * @param actions the actions as they were sent, because the paths count from those
 * @returns the errors no field can show, saying where they are
 */
export function placeErrors(errors: Record<string, string>, actions: readonly ActionDraft[]): string[] {
  return Object.entries(errors).flatMap(([path, serverMessage]) => {
    const [, actionIndex, stepIndex, materialIndex, field = path] = PATH.exec(path) ?? [];
    const message = plainMessage(field, serverMessage);
    const action = actions[Number(actionIndex)];
    if (!action) return [serverMessage];

    const step = action.keptSteps()[Number(stepIndex)];
    const placed = step
      ? showOnStep(step, materialIndex, field, message)
      : showOnAction(action, field, message);
    if (!placed) return [`Action ${Number(actionIndex) + 1}${step ? `, step ${Number(stepIndex) + 1}` : ''}: ${serverMessage}`];

    action.open.set(true);
    step?.open.set(true);
    return [];
  });
}

function showOnAction(action: ActionDraft, field: string, message: string): boolean {
  if (field === 'steps') {
    action.problem.set(message);
    return true;
  }
  const name = field.replace(RULE, '');
  return action.fields.showError(name, message)
    || (LIMIT_FIELDS.includes(name) && action.fields.showError('limit', message));
}

function showOnStep(
  step: ReturnType<ActionDraft['keptSteps']>[number],
  materialIndex: string | undefined,
  field: string,
  message: string,
): boolean {
  if (field === 'stepType') {
    setServerError(step.kindControl, message);
    step.kindControl.markAsTouched();
    return true;
  }
  if (field === 'materials') {
    step.problem.set(message);
    return true;
  }
  const form = materialIndex === undefined ? step.fields() : step.materials()[Number(materialIndex)];
  return form?.showError(field.replace(RULE, ''), message) ?? false;
}

function plainMessage(field: string, message: string): string {
  if (PLAIN[field]) return PLAIN[field];
  if (/\bis required\b/.test(message)) return 'Fill this in.';
  if (message === 'missing or not a valid value') return 'This value can\'t be used.';
  if (message.endsWith('is not a known domain')) return 'This domain no longer exists.';
  return message;
}
