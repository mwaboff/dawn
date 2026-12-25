import { DestroyRef, ElementRef, Signal, afterRenderEffect, computed, inject, signal } from '@angular/core';

/** In px, and the same as in `countdown-bar.css`. */
const GAP = 8;
const ADD = 64;
const MORE = 80;

/** How many chips, from the first, fit in a row that also holds "Add" and, if not all of them fit, "3 more". */
export function chipsThatFit(rowWidth: number, chipWidths: readonly number[]): number {
  const fitting = (room: number) => {
    let used = 0;
    const firstTooMany = chipWidths.findIndex(width => (used += width + GAP) > room);
    return firstTooMany === -1 ? chipWidths.length : firstTooMany;
  };
  const room = rowWidth - ADD;
  return fitting(room) === chipWidths.length ? chipWidths.length : fitting(room - MORE - GAP);
}

/**
 * The same for the chips on the page, which are measured before the browser paints. Call it in the
 * component of the row. All chips have to be there, because only a chip can tell how wide it is; the
 * row's class `is-measuring` gives each the least it needs.
 *
 * @param content is read so that the chips are measured again when it changes
 */
export function countFittingChips(chips: Signal<readonly ElementRef<HTMLElement>[]>, content: Signal<unknown>): Signal<number> {
  const row = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const rowWidth = signal(Infinity);
  const chipWidths = signal<readonly number[]>([]);
  const fontsLoaded = signal(false);

  afterRenderEffect(() => {
    content();
    fontsLoaded();
    row.classList.add('is-measuring');
    chipWidths.set(chips().map(({ nativeElement }) => nativeElement.getBoundingClientRect().width));
    row.classList.remove('is-measuring');
  });
  document.fonts?.ready.then(() => fontsLoaded.set(true));

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(([entry]) => rowWidth.set(entry.contentRect.width));
    observer.observe(row);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
  return computed(() => chipsThatFit(rowWidth(), chipWidths()));
}
