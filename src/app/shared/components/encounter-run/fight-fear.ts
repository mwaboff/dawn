import { InjectionToken, Signal } from '@angular/core';

/** The most Fear a GM can hold. The server refuses more. */
export const FEAR_MAX = 12;

/** One change to Fear, which may fail to be saved. */
export interface FearChange {
  /** It could not be saved, and the GM took it back in the Fear counter or left the page. */
  readonly isDropped: Signal<boolean>;
}

/** The Fear that a fight in a campaign is played with. The page that counts it provides this. */
export interface FightFear {
  readonly fear: Signal<number>;
  readonly fearFailed: Signal<boolean>;
  setFear(fear: number): FearChange;
}

/** Not provided where there is no counter. Costs in Fear are only shown there. */
export const FIGHT_FEAR = new InjectionToken<FightFear>('FIGHT_FEAR');
