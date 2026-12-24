import { InjectionToken, Signal } from '@angular/core';

/** One change to Fear, which may fail to be saved. */
export interface FearChange {
  /** The GM took it back in the Fear counter, because it could not be saved. */
  readonly isDropped: Signal<boolean>;
}

/** The Fear that a fight in a campaign is played with. The page that counts it provides this. */
export interface FightFear {
  readonly fear: Signal<number>;
  setFear(fear: number): FearChange;
}

/** Not provided where there is no counter. Costs in Fear are only shown there. */
export const FIGHT_FEAR = new InjectionToken<FightFear>('FIGHT_FEAR');
