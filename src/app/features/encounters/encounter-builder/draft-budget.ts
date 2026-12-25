import { Signal, computed } from '@angular/core';

import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import { BestiaryPick, PointsLeftWith } from '../../../shared/components/bestiary/bestiary.model';
import {
  AdversaryTypeKey, BattleBudget, ChosenAdjustments, HiddenShare, battleBudget,
} from '../../../shared/utils/battle-points.utils';
import { firstBelow, highestTier, inFight, typeOf } from './fight-roster.utils';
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
  /** Whether the fight gets the point for a lower tier, also once `added` is in it. */
  isLowerTier: (added?: AdversaryData) => boolean;
  /** Everything on screen that costs points, to compare with what the saved numbers belong to. */
  budgetInputs: Signal<string>;
  saved: Signal<SavedPoints>;
}

export function visibleTypes(roster: readonly FightCopy[]): AdversaryTypeKey[] {
  return inFight(roster).map(typeOf).filter(type => type !== undefined);
}

/**
 * Whether the fight gets the point for a lower tier, also once `added` is in it. Without a party tier,
 * what was saved stands. So it does with an adversary the user may not see, whose tier is unknown.
 */
export function lowerTierPoint(
  roster: readonly FightCopy[], tier: number | undefined, saved: boolean, added?: AdversaryData,
): boolean {
  if (tier === undefined) return saved;
  const holdsHidden = inFight(roster).some(copy => !typeOf(copy));
  return !!firstBelow(roster, tier) || (added?.tier ?? tier) < tier || (saved && holdsHidden);
}

/** The likely tier of an encounter saved without one, if it leaves the numbers as they were saved. */
export function assumedTier(roster: readonly FightCopy[], partyTier: number | undefined, saved: boolean): number | undefined {
  const tier = partyTier ?? highestTier(roster);
  return tier !== undefined && lowerTierPoint(roster, tier, saved) === saved ? tier : undefined;
}

/** The points of the fight on screen: what it costs, and what it may cost. */
export function draftPoints({ roster, partySize, adjustments, isLowerTier, budgetInputs, saved }: DraftPointsSources) {
  const holdsHidden = computed(() => inFight(roster()).some(copy => !typeOf(copy)));

  /** The budget once a pick is in the fight. */
  const budgetWith = computed(() => {
    const types = visibleTypes(roster());
    const [size, chosen] = [partySize(), adjustments()];
    const hidden = holdsHidden() ? saved().hidden : undefined;
    return (pick?: BestiaryPick): BattleBudget => battleBudget(
      pick ? [...types, ...Array(pick.count).fill(pick.adversary.adversaryType)] : types,
      size, { ...chosen, lowerTier: isLowerTier(pick?.adversary) }, hidden,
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
