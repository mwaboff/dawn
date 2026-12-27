import { JournalAudience, JournalPin, JournalPinLink, JournalPoint } from '../../../models/journal-api.model';
import { Size } from '../picture/zoom-area/zoom';
import { PIN_SIGNS } from './pin-sign/pin-sign';

/** `audience` only for a GM, `forYou` only for a player. */
export type ReadablePin = Omit<JournalPin, 'forYou' | 'link'> & {
  readonly forYou?: boolean;
  readonly audience?: JournalAudience;
  readonly link?: JournalPinLink;
};

/** What a pin is called. One without a label goes by where it leads, or by its sign. */
export function pinName({ label, link, sign }: ReadablePin): string {
  return label || link?.title || (PIN_SIGNS[sign] ?? PIN_SIGNS.STAR).name;
}

/** Pins this close to each other look like one. */
const STACK_PX = 4;

/** After `last` was tapped: the next one of those that lie on the same spot as `pin`, or `pin` itself. */
export function nextInStack(pins: readonly ReadablePin[], pin: ReadablePin, picture: Size, last: string | null): ReadablePin {
  const stack = pins.filter(other => distance(other, pin, picture) < STACK_PX);
  const at = stack.findIndex(({ id }) => id === last);
  return at < 0 ? pin : stack[(at + 1) % stack.length];
}

function distance(a: JournalPoint, b: JournalPoint, picture: Size): number {
  return Math.hypot((a.x - b.x) * picture.width, (a.y - b.y) * picture.height);
}

/** The pin closest to a spot, if there is one within `reach`, in the units of `picture`. */
export function closestPin(pins: readonly ReadablePin[], spot: JournalPoint, picture: Size, reach = Infinity): ReadablePin | null {
  const away = (pin: ReadablePin) => distance(pin, spot, picture);
  const closest = pins.reduce<ReadablePin | null>((best, pin) => (best && away(best) <= away(pin) ? best : pin), null);
  return closest && away(closest) <= reach ? closest : null;
}
