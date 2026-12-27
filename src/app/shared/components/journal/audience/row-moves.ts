/** Less can be a rounding of the same place. */
const MOVED_PX = 4;

/**
 * Knows when the rows of a small window came up or moved, for whatever reason, so that a tap which was aimed
 * at the row before can be told from one that is meant. Scrolling doesn't count: that was the finger itself.
 */
export class RowMoves {
  private readonly places = new Map<Element, number>();
  private readonly movedAt = new WeakMap<Element, number>();
  private frame = 0;

  /** Looks at every frame, because nothing tells when a window that hangs at the bottom grows. */
  watch(rows: () => Iterable<Element>): void {
    const look = () => {
      for (const row of rows()) {
        const place = placeOf(row);
        const before = this.places.get(row);
        if (before === undefined || Math.abs(place - before) >= MOVED_PX) this.movedAt.set(row, performance.now());
        this.places.set(row, place);
      }
      this.frame = requestAnimationFrame(look);
    };
    look();
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
  }

  /** As in `performance.now()`. */
  lastMoveOf(row: Element): number {
    return this.movedAt.get(row) ?? -Infinity;
  }
}

function placeOf(row: Element): number {
  let place = row.getBoundingClientRect().top;
  for (let around = row.parentElement; around; around = around.parentElement) place += around.scrollTop;
  return place;
}
