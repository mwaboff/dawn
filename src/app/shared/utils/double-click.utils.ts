/** Longer than between the two of a double click or tap, and shorter than between two clicks on purpose. */
export const DOUBLE_CLICK_MS = 400;

const lastClicks = new WeakMap<EventTarget, number>();

/**
 * For a button whose second click would do something else or cost something. Counts for fingers and keys
 * too, for which not every browser fills in `detail`.
 *
 * @returns whether the click belongs to a double click that began on the same button
 */
export function isSecondClick({ currentTarget, detail, timeStamp }: MouseEvent): boolean {
  if (!currentTarget) return detail > 1;
  const isSecond = detail > 1 || timeStamp - (lastClicks.get(currentTarget) ?? -Infinity) < DOUBLE_CLICK_MS;
  lastClicks.set(currentTarget, timeStamp);
  return isSecond;
}

/** For the same button: Enter, held down, clicks it again and again. Call it with every `keydown`. */
export function ignoreHeldEnter(event: KeyboardEvent): void {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}
