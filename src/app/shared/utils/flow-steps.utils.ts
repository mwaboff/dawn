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
