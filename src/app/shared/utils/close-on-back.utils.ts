import { Location } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';

/** The entries of the browser's history made here know themselves by this. */
const MARK = 'closesOnBack';
let entries = 0;

/**
 * How many entries of `closeOnBack` lie on top of the page's own, for a page that counts its way back in the history.
 * What closes with its page leaves its entry there.
 */
export function entriesOnTop(location: Location): 0 | 1 {
  return markOf(location) === undefined ? 0 : 1;
}

/**
 * For something that covers the whole screen, where people press the browser's Back, or the phone's, to get rid
 * of it: Back then closes it instead of leaving the page. Call it where `inject` works, when it opens.
 *
 * It adds an entry to the history, a copy of the current one, so the page itself notices nothing.
 *
 * @param close runs when it has to go
 * @returns what every other way of closing has to call instead of `close`, so that no entry is left behind
 */
export function closeOnBack(close: () => void): () => void {
  const location = inject(Location);
  const entry = `${Date.now()}-${++entries}`;
  const isInFront = () => markOf(location) === entry;

  location.go(location.path(true), '', { ...(location.getState() as object | null), [MARK]: entry });
  const moves = location.subscribe(() => {
    if (!isInFront()) close();
  });
  // If it goes with its page, the history belongs to whatever comes next.
  inject(DestroyRef).onDestroy(() => moves.unsubscribe());

  return () => (isInFront() ? location.back() : close());
}

function markOf(location: Location): unknown {
  return (location.getState() as Record<string, unknown> | null)?.[MARK];
}
