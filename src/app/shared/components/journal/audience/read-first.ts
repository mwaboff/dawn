import { afterRenderEffect } from '@angular/core';

/** Less than this nobody needs to read a line and decide. */
const READ_MS = 1000;

/**
 * For a line that says why something was not saved, such as that others can see it now. Whatever sends it again has to be
 * an answer to that, not the second tap of two or an Enter held down. Call it where `inject` works.
 *
 * @param message what is on screen, or null
 * @returns whether that has not been there long enough to be read
 */
export function readFirst(message: () => string | null | undefined): () => boolean {
  let known: string | null | undefined;
  let shownAt = -Infinity;
  afterRenderEffect(() => {
    const now = message();
    if (now && now !== known) shownAt = performance.now();
    known = now;
  });
  return () => performance.now() - shownAt < READ_MS;
}
