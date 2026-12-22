import { InjectionToken, Provider, Signal, Type, forwardRef } from '@angular/core';

/**
 * A step in character creation or level-up that can say what the player still has to do. The page
 * shows the text next to its Next button, so a blocked button is never a dead end.
 *
 * `missing` is wording only and never decides whether Next opens: that stays with the page's
 * completed steps. Keep it null exactly when the step is complete. Name the first thing left to do,
 * as one short sentence: "Choose a potion to continue."
 */
export interface FlowStep {
  readonly missing: Signal<string | null>;
}

export const FLOW_STEP = new InjectionToken<FlowStep>('FLOW_STEP');

/**
 * Registers a step component with the page that renders it. The page finds it with
 * `viewChild(FLOW_STEP)`, so nothing has to be bound in the page's template.
 *
 * @example providers: [provideFlowStep(() => StartingItems)]
 */
export function provideFlowStep(step: () => Type<FlowStep>): Provider {
  return { provide: FLOW_STEP, useExisting: forwardRef(step) };
}

/** One entry in a flow's step list. */
export interface FlowTab<Id extends string = string> {
  id: Id;
  label: string;
}
