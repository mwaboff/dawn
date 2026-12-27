import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, effect, inject } from '@angular/core';

import { isSecondClick } from '../utils/double-click.utils';

/** Longer than a finger needs for the second tap of two, or for a tap it had begun before the screen changed. */
export const SETTLE_MS = 400;

interface Tap {
  readonly target: EventTarget | null;
  readonly timeStamp: number;
}

/**
 * Tells a tap that was meant from one that found something else under the finger than was there a moment ago.
 * A button that gives players something to see, or takes it from them, asks:
 * - `isMeant`, always.
 * - `watch`, if it can mean something else, or stand elsewhere, from one moment to the next.
 * - `readFirst`, if there can be a line that has to be read before. For the Journal, in `journal/audience/read-first.ts`.
 * - `ignoreHeldEnter`, for its `keydown`. In `utils/double-click.utils.ts`.
 *
 * Inject it where the tap before can happen, such as the button that opens a window.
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
   * Neither the second tap of two on this button, nor one right after a tap elsewhere. Ask it before anything else:
   * it knows only those second taps whose first one it was asked about.
   *
   * @param group taps inside it don't count as elsewhere, for a list that is ticked quickly
   */
  isMeant(event: MouseEvent, group?: Node | null): boolean {
    const isSecond = isSecondClick(event);
    return !isSecond && !this.isHasty(event, group);
  }

  /**
   * @param group as for `isMeant`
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
   * @returns whether a tap came right after such a change, and so was meant for what was there before
   */
  watch(value: () => unknown): (event: MouseEvent) => boolean {
    let known: { readonly value: unknown } | null = null;
    let changedAt = -Infinity;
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
