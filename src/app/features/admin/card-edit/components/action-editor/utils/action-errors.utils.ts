import { setServerError } from '../../../../../../shared/components/entity-form/entity-form.utils';
import { ActionDraft } from './action-draft';

const PATH = /^actions\[(\d+)\](?:\.steps\[(\d+)\])?\.?(.*)$/;

/** The server names a rule between fields after the field it belongs beside. */
const RULE = /(Exclusive|Capped|Allowed)$/;

/**
 * Shows each of the server's errors beside its field, opening the rows that hide it.
 *
 * @param actions the actions as they were sent, because the paths count from those
 * @returns the errors no field can show, saying where they are
 */
export function placeErrors(errors: Record<string, string>, actions: readonly ActionDraft[]): string[] {
  return Object.entries(errors).flatMap(([path, serverMessage]) => {
    const [, actionIndex, stepIndex, field = path] = PATH.exec(path) ?? [];
    const message = plainMessage(serverMessage);
    const action = actions[Number(actionIndex)];
    if (!action) return [serverMessage];

    const step = action.keptSteps()[Number(stepIndex)];
    const placed = step ? showOnStep(step, field, message) : showOnAction(action, field, message);
    if (!placed) return [`Action ${Number(actionIndex) + 1}${step ? `, step ${Number(stepIndex) + 1}` : ''}: ${serverMessage}`];

    action.open.set(true);
    step?.open.set(true);
    return [];
  });
}

function showOnAction(action: ActionDraft, field: string, message: string): boolean {
  return action.fields.showError(field.replace(RULE, ''), message);
}

function showOnStep(
  step: ReturnType<ActionDraft['keptSteps']>[number],
  field: string,
  message: string,
): boolean {
  if (field === 'stepType') {
    setServerError(step.kindControl, message);
    step.kindControl.markAsTouched();
    return true;
  }
  return step.fields()?.showError(field.replace(RULE, ''), message) ?? false;
}

/** The server names fields in a way the admin doesn't know. */
function plainMessage(message: string): string {
  if (/\bis required\b/.test(message)) return 'Fill this in.';
  if (message === 'missing or not a valid value') return 'This value can\'t be used.';
  if (message.endsWith('is not a known domain')) return 'This domain no longer exists.';
  return message;
}
