import { JournalPoint } from '../../../models/journal-api.model';
import { Size } from '../picture/zoom-area/zoom';

/** Half of a sign, and of the dot that takes its place where there is no room for it, in px. */
const SIGN_PX = 17;
const DOT_PX = 9;
/** Between the middle of a sign and its label. */
const LABEL_PX = 20;

export type LabelSide = 'below' | 'above' | 'right' | 'left';
const SIDES: readonly LabelSide[] = ['below', 'above', 'right', 'left'];

export interface PinToLayOut extends JournalPoint {
  readonly id: string;
  /** How large its label is, if it has one. */
  readonly label?: Size;
}

export interface PinLook {
  readonly isDot: boolean;
  /** Where its label stands. Null while there is no room for it. */
  readonly side: LabelSide | null;
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Finds room for signs and labels, so that none covers another. The first pins come first, and what finds no
 * room waits until the map is closer.
 *
 * @param sheets how large the map is drawn: the smallest and the largest that this has to hold for
 * @param before the last result. A label stays on its side as long as it can
 */
export function layOutPins(pins: readonly PinToLayOut[], sheets: readonly Size[], before?: ReadonlyMap<string, PinLook>): ReadonlyMap<string, PinLook> {
  const taken: Box[][] = sheets.map(() => []);
  const take = (boxes: Box[]) => boxes.forEach((box, i) => taken[i].push(box));
  const isFree = (boxes: Box[]) => boxes.every((box, i) => !taken[i].some(other => overlap(box, other)));

  const dots = new Set<string>();
  for (const pin of pins) {
    const signs = sheets.map(sheet => signBox(pin, sheet, SIGN_PX));
    const hasRoom = isFree(signs);
    if (!hasRoom) dots.add(pin.id);
    take(hasRoom ? signs : sheets.map(sheet => signBox(pin, sheet, DOT_PX)));
  }

  const looks = new Map<string, PinLook>();
  for (const pin of pins) {
    const last = before?.get(pin.id)?.side;
    const side = dots.has(pin.id) || !pin.label ? undefined : [...(last ? [last] : []), ...SIDES].find(candidate => {
      const labels = sheets.map(sheet => labelBox(pin, pin.label!, sheet, candidate));
      const fits = labels.every((label, i) => isInside(label, sheets[i])) && isFree(labels);
      if (fits) take(labels);
      return fits;
    });
    looks.set(pin.id, { isDot: dots.has(pin.id), side: side ?? null });
  }
  return looks;
}

function signBox(pin: JournalPoint, sheet: Size, half: number): Box {
  const [x, y] = [pin.x * sheet.width, pin.y * sheet.height];
  return { left: x - half, top: y - half, right: x + half, bottom: y + half };
}

function labelBox(pin: JournalPoint, { width, height }: Size, sheet: Size, side: LabelSide): Box {
  const [x, y] = [pin.x * sheet.width, pin.y * sheet.height];
  const left = side === 'right' ? x + LABEL_PX : side === 'left' ? x - LABEL_PX - width : x - width / 2;
  const top = side === 'below' ? y + LABEL_PX : side === 'above' ? y - LABEL_PX - height : y - height / 2;
  return { left, top, right: left + width, bottom: top + height };
}

function overlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function isInside({ left, top, right, bottom }: Box, { width, height }: Size): boolean {
  return left >= 0 && top >= 0 && right <= width && bottom <= height;
}
