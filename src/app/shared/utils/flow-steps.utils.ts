import { FlowTab } from '../models/flow-step.model';

/**
 * Whether the player may open a step. Going back is always allowed; going on needs every step
 * before the target to be finished.
 */
export function isStepOpen(
  tabs: readonly FlowTab[],
  activeId: string,
  targetId: string,
  unfinished: ReadonlySet<string>,
): boolean {
  const target = tabs.findIndex(t => t.id === targetId);
  if (target <= tabs.findIndex(t => t.id === activeId)) return true;
  return !tabs.slice(0, target).some(t => unfinished.has(t.id));
}

export interface FlowPosition<Id extends string = string> {
  /** 1-based, for "Step 3 of 11". */
  number: number;
  active?: FlowTab<Id>;
  previous?: FlowTab<Id>;
  next?: FlowTab<Id>;
  /** The step holding up Next, named so a blocked button is never a dead end. */
  blockedBy?: FlowTab<Id>;
}

/**
 * Why Next is closed, or null when it is open. `missing` is the current step's own wording, used
 * only when that step is the one holding things up.
 */
export function blockedReason(position: FlowPosition, missing: string | null = null): string | null {
  const step = position.blockedBy;
  if (!step) return null;
  return (step.id === position.active?.id ? missing : null) ?? `Finish ${step.label} to continue.`;
}

export function flowPosition<Id extends string>(
  tabs: readonly FlowTab<Id>[],
  activeId: Id,
  unfinished: ReadonlySet<string>,
): FlowPosition<Id> {
  const index = tabs.findIndex(t => t.id === activeId);
  const next = tabs[index + 1];
  return {
    number: index + 1,
    active: tabs[index],
    previous: tabs[index - 1],
    next,
    blockedBy: next && tabs.slice(0, index + 1).find(t => unfinished.has(t.id)),
  };
}

/**
 * What to say on a step that needs a set number of picks: "Choose a stance to continue.", then
 * "Choose 1 more stance to continue." once there is a start. Null when there are enough.
 */
export function pickPrompt(verb: string, picked: number, needed: number, noun: string): string | null {
  const left = needed - picked;
  if (left <= 0) return null;
  const count = picked > 0 ? `${left} more ` : left === 1 ? 'a ' : `${left} `;
  return `${verb} ${count}${noun}${left === 1 ? '' : 's'} to continue.`;
}
