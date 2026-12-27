import { Point, Size } from '../../picture/zoom-area/zoom';

/** Between a spot and its name, and between two names. */
const GAP_PX = 20;
const ROW_PX = 3;

export interface NameToPlace extends Point {
  readonly id: number;
  readonly name: Size;
}

/** From the spot to the upper edge of its name, by the ID of the ping. */
export type NamePlaces = ReadonlyMap<number, number>;

/**
 * Puts each name above its spot, or below it where the box ends or an earlier name is. Sideways a name begins at
 * the left edge of the box, ends at the right one, and moves in between with its spot.
 *
 * @param before the last result. A name stays where it is as long as it can, also when the other one has gone
 */
export function placeNames(spots: readonly NameToPlace[], box: Size, before?: NamePlaces): NamePlaces {
  const taken: { left: number; right: number; top: number; bottom: number }[] = [];
  return new Map(spots.map(({ id, x, y, name: { width, height } }) => {
    const left = x - nameShift(x, box.width) * width;
    const above = -GAP_PX - height;
    const row = height + ROW_PX;
    const last = before?.get(id);
    const inside = [...(last === undefined ? [] : [last]), above, GAP_PX, above - row, GAP_PX + row].filter(top => y + top >= 0 && y + top + height <= box.height);
    const isFree = (top: number) => !taken.some(other => left < other.right && other.left < left + width && y + top < other.bottom && other.top < y + top + height);
    const top = inside.find(isFree) ?? inside[0] ?? above;
    taken.push({ left, right: left + width, top: y + top, bottom: y + top + height });
    return [id, top];
  }));
}

/** How much of a name lies left of its spot, from 0 to 1. */
export function nameShift(x: number, width: number): number {
  return Math.min(Math.max(x / width, 0), 1);
}
