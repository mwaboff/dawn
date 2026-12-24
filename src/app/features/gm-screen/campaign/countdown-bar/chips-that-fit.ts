/** In px. The least a chip needs; the other three are the same as in `countdown-bar.css`. */
const CHIP = 150;
const GAP = 8;
const ADD = 64;
const MORE = 80;

/** How many chips fit in a row that also holds "Add" and, if not all of them fit, "3 more". */
export function chipsThatFit(width: number, count: number): number {
  const fitting = (room: number) => Math.max(0, Math.floor((room + GAP) / (CHIP + GAP)));
  const room = width - ADD - GAP;
  return fitting(room) >= count ? count : fitting(room - MORE - GAP);
}
