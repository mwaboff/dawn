import { Signal, computed } from '@angular/core';

import { BestiaryPick, PointsLeftWith } from '../../../shared/components/bestiary/bestiary.model';
import {
  AdversaryTypeKey, BattleBudget, ChosenAdjustments, HiddenShare, battleBudget,
} from '../../../shared/utils/battle-points.utils';
import { inFight, typeOf } from './fight-roster.utils';
import { FightCopy } from './fight.model';

/** What the server's numbers for the saved encounter are, and what they belong to. */
export interface SavedPoints {
  budgetInputs: string;
  budget?: BattleBudget;
  hidden?: HiddenShare;
}

export interface DraftPointsSources {
  roster: Signal<readonly FightCopy[]>;
  partySize: Signal<number>;
  adjustments: Signal<ChosenAdjustments>;
  /** Everything on screen that costs points, to compare with what the saved numbers belong to. */
  budgetInputs: Signal<string>;
  saved: Signal<SavedPoints>;
}

export function visibleTypes(roster: readonly FightCopy[]): AdversaryTypeKey[] {
  return inFight(roster).map(typeOf).filter(type => type !== undefined);
}

/** The points of the fight on screen: what it costs, and what it may cost. */
export function draftPoints({ roster, partySize, adjustments, budgetInputs, saved }: DraftPointsSources) {
  const holdsHidden = computed(() => inFight(roster()).some(copy => !typeOf(copy)));

  /** The budget once a pick is in the fight. */
  const budgetWith = computed(() => {
    const types = visibleTypes(roster());
    const [size, chosen] = [partySize(), adjustments()];
    const hidden = holdsHidden() ? saved().hidden : undefined;
    return (pick?: BestiaryPick): BattleBudget => battleBudget(
      pick ? [...types, ...Array(pick.count).fill(pick.adversary.adversaryType)] : types, size, chosen, hidden,
    );
  });
  const pointsLeftWith = computed<PointsLeftWith>(() => {
    const budget = budgetWith();
    return pick => budget(pick).left;
  });
  const savedBudget = computed(() => {
    const known = saved();
    return known.budgetInputs === budgetInputs() ? known.budget : undefined;
  });

  return {
    budgetWith,
    pointsLeftWith,
    /** The server's numbers for what is saved, and otherwise what they will be. */
    budget: computed(() => savedBudget() ?? budgetWith()()),
    /** Only the server knows what a hidden adversary costs, so after a change the numbers can be off. */
    budgetIsGuess: computed(() => holdsHidden() && !savedBudget()),
  };
}
