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

/** The pin closest to a spot, if there is one within `reach`, in the units of `picture`. */
export function closestPin(pins: readonly ReadablePin[], spot: JournalPoint, picture: Size, reach = Infinity): ReadablePin | null {
  const distance = (pin: ReadablePin) => Math.hypot((pin.x - spot.x) * picture.width, (pin.y - spot.y) * picture.height);
  const closest = pins.reduce<ReadablePin | null>((best, pin) => (best && distance(best) <= distance(pin) ? best : pin), null);
  return closest && distance(closest) <= reach ? closest : null;
}
