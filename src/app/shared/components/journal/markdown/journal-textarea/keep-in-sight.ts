/** Top and bottom of a line of text on screen. */
export interface Line {
  readonly top: number;
  readonly bottom: number;
}

/** Room left under a line that was scrolled into sight. */
const ROOM = 8;

/** Scrolls `part` down as far as `line` needs to be inside it, and returns how far it went. */
export function revealLine(part: Element, line: Line): number {
  const hidden = line.bottom + ROOM - part.getBoundingClientRect().bottom;
  if (hidden <= 0) return 0;
  const before = part.scrollTop;
  part.scrollTop += hidden;
  return part.scrollTop - before;
}

/** The same for a line that may also be too far up. `stuck`: the height of what covers the top of `part`, in px. */
export function bringIntoSight(part: Element, line: Line, stuck = 0): void {
  const hidden = part.getBoundingClientRect().top + stuck + ROOM - line.top;
  if (hidden > 0) part.scrollTop -= hidden;
  else revealLine(part, line);
}

/** Hangs the list from the bar under the line being written, or over it where there is no room below. */
export function hangList(list: HTMLElement, bar: HTMLElement, line: Line): void {
  const { top, bottom } = bar.getBoundingClientRect();
  const limit = Math.min(window.innerHeight, bar.parentElement!.getBoundingClientRect().bottom);
  const height = list.offsetHeight;
  const under = Math.max(line.bottom + 6, bottom + 4);
  const over = line.top - 6 - height;
  list.style.top = `${(under + height > limit && over >= 0 ? over : under) - top}px`;
}

/** Scrolls only the list: `scrollIntoView` could move the page as well. */
export function showChoice(list: HTMLElement, choice: HTMLElement): void {
  const lowest = choice.offsetTop + choice.offsetHeight - list.clientHeight;
  list.scrollTop = Math.min(choice.offsetTop, Math.max(list.scrollTop, lowest));
}
