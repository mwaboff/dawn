import { afterRenderEffect, untracked } from '@angular/core';

import { READING_MS } from '../readers-changed';

/**
 * For a line that says that others can see something than the GM thought. Whatever sends it after that has to be an
 * answer to the line, not the second tap of two or an Enter held down. Call it where `inject` works.
 *
 * @param message what the line says, or null while there is none
 * @returns whether a tap or a key came before the GM can have read it
 */
export function readFirst(message: () => string | null | undefined): (event: Pick<Event, 'timeStamp'>) => boolean {
  let shown: string | null = null;
  let shownAt = -Infinity;
  afterRenderEffect(() => {
    const now = message() ?? null;
    if (now !== null && now !== shown) shownAt = performance.now();
    shown = now;
  });
  return ({ timeStamp }) => {
    const now = untracked(message) ?? null;
    return (now !== null && now !== shown) || timeStamp < shownAt + READING_MS;
  };
}
