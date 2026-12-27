import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, effect, inject } from '@angular/core';

/** Longer than a finger needs for the second tap of two, or for a tap it had begun before the screen changed. */
export const SETTLE_MS = 400;

interface Tap {
  readonly target: EventTarget | null;
  readonly timeStamp: number;
}

/**
 * Tells a tap that was meant from one that found something else under the finger than was there a moment ago.
 * For whatever gives players something to see. Inject it where the tap before can happen, such as the button
 * that opens a window. The second tap on the same button is for `isSecondClick`.
 */
@Injectable({ providedIn: 'root' })
export class DeliberateTaps {
  private latest: Tap | null = null;
  private before: Tap | null = null;

  constructor() {
    const document = inject(DOCUMENT);
    // First of all, also for a click that something stops on its way.
    const onClick = ({ target, timeStamp }: MouseEvent) => {
      this.before = this.latest;
      this.latest = { target, timeStamp };
    };
    document.addEventListener('click', onClick, { capture: true });
    inject(DestroyRef).onDestroy(() => document.removeEventListener('click', onClick, { capture: true }));
  }

  /**
   * @param group taps inside it don't count as elsewhere, for a list that is ticked quickly
   * @returns whether something else was tapped right before
   */
  isHasty({ timeStamp }: MouseEvent, group?: Node | null): boolean {
    const { before } = this;
    if (!before || (before.target instanceof Node && group?.contains(before.target))) return false;
    return isSoonAfter(timeStamp, before.timeStamp);
  }

  /**
   * For a button that means something else once a value has changed. Call it where `inject` works.
   *
   * @param changedAt now, for a button that can appear under the finger by itself
   * @returns whether a tap came right after such a change, and so was meant for what was there before
   */
  watch(value: () => unknown, changedAt = -Infinity): (event: MouseEvent) => boolean {
    let known: { readonly value: unknown } | null = null;
    effect(() => {
      const now = value();
      if (known && known.value !== now) changedAt = performance.now();
      known = { value: now };
    });
    // Also a tap from before the change, which a busy phone hands over late.
    return ({ timeStamp }) => timeStamp - changedAt < SETTLE_MS;
  }
}

/** Times as in `event.timeStamp` and `performance.now()`. */
export function isSoonAfter(time: number, earlier: number): boolean {
  return time >= earlier && time - earlier < SETTLE_MS;
}
