import { Location } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';

/** The entries of the browser's history made here know themselves by this. */
const MARK = 'closesOnBack';
/** What goes with its page may be taken along by it: longer than the browser needs for that. */
const PAGE_MOVES_MS = 500;
let entries = 0;

/**
 * How many entries of `closeOnBack` lie on top of the page's own, for a page that counts its way back in the history.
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
  inject(DestroyRef).onDestroy(() => {
    moves.unsubscribe();
    // The page may be on its way elsewhere in the history. If it stays, its next Back must not do nothing.
    if (isInFront()) setTimeout(() => isInFront() && location.back(), PAGE_MOVES_MS);
  });

  return () => (isInFront() ? location.back() : close());
}

/** For a page that opens with nothing on top of it, such as after a reload, where Back would do nothing. Call it where `inject` works. */
export function leaveForgottenEntry(): void {
  const location = inject(Location);
  if (entriesOnTop(location)) location.back();
}

function markOf(location: Location): unknown {
  return (location.getState() as Record<string, unknown> | null)?.[MARK];
}
