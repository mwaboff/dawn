import { signal } from '@angular/core';

import { FeatureCost } from '../../utils/feature-cost.utils';
import { FEAR_MAX, FearChange, FightFear } from './fight-fear';

/** What a spotlight was paid with, so that taking it back returns that. */
export interface Payment {
  readonly cost: FeatureCost;
  /** Who marked the Stress or HP. */
  readonly payerId?: number;
  readonly fearChange?: FearChange;
}
/** By row, one for each spotlight set here, undefined for a free one. */
export type Payments = ReadonlyMap<number, readonly (Payment | undefined)[]>;

/**
 * What the spotlights of this GM turn were paid with, of those that were set here. It belongs to the
 * fight and not to a view of it, so it is the same when the GM opens another fight and comes back.
 */
export class SpotlightPayments {
  private readonly payments = signal<Payments>(new Map());
  readonly all = this.payments.asReadonly();
  /** Where the Fear is counted now, or was last. The page that has the fight on screen sets it. */
  counter: FightFear | null = null;

  last(rowId: number): Payment | undefined {
    return this.payments().get(rowId)?.at(-1);
  }

  add(rowId: number, payment: Payment | undefined): void {
    this.payments.update(all => new Map(all).set(rowId, [...(all.get(rowId) ?? []), payment]));
  }

  /** Removes the newest ones and returns them. */
  remove(rowId: number, count = 1): readonly (Payment | undefined)[] {
    const ofRow = this.payments().get(rowId) ?? [];
    if (count <= 0 || ofRow.length === 0) return [];
    this.payments.update(all => new Map(all).set(rowId, ofRow.slice(0, -count)));
    return ofRow.slice(-count);
  }

  set(payments: Payments): void {
    this.payments.set(payments);
  }

  clear(): void {
    this.payments.set(new Map());
  }

  /** Gives back the Fear of spotlights that never came to be, and returns how much that is. */
  returnFear(payments: readonly (Payment | undefined)[]): number {
    const amount = payments.filter(isFearSpent).reduce((sum, { cost }) => sum + cost.amount, 0);
    if (amount === 0 || !this.counter) return 0;
    const { isDropped } = this.counter.setFear(Math.min(FEAR_MAX, this.counter.fear() + amount));
    return isDropped() ? 0 : amount;
  }
}

/** Not if the GM has got it back already, in the Fear counter. */
export function isFearSpent(payment: Payment | undefined): payment is Payment {
  return payment?.cost.resource === 'fear' && !payment.fearChange?.isDropped();
}
