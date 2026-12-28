import { computed, signal } from '@angular/core';

import { GmJournalPin, JournalAudience, JournalPageRef, JournalPinRequest, JournalPinSign, JournalPoint } from '../../../models/journal-api.model';
import { GM_ONLY, isSameAudience } from '../audience/audience-changes';
import { ReadablePin } from './map-pin';

/** Of a pin that the server doesn't have yet. */
export const NEW_PIN_ID = 'new';

/** A whole pin lies on the map only this far from the edges, as a part of the map. */
const EDGE = .015;

/** Who a new pin is for as soon as it is there. */
export interface ChosenReaders {
  readonly audience: JournalAudience;
  /** Whoever gets it gets the map too. */
  readonly opensMap: boolean;
}

/** One pin in its window, as the GM has written it so far. */
export class WrittenPin {
  readonly label = signal('');
  readonly sign = signal<JournalPinSign>('STAR');
  readonly link = signal<JournalPageRef | null>(null);
  readonly readers = signal<ChosenReaders>({ audience: GM_ONLY, opensMap: false });

  readonly isSaving = signal(false);
  readonly problem = signal<string | null>(null);
  /** The problem is one that the GM has to look at before anything is sent again. */
  readonly mustLook = signal(false);
  /** Null for a new one. */
  readonly id = signal<string | null>(null);
  /** The last try had no answer, so the server may have it. */
  mayBeStored = false;
  /** What the GM is asked before it is done. */
  readonly asking = signal<'delete' | 'discard' | null>(null);
  /** The GM has said yes, and nothing else since. If it is gone now, that is why. */
  isBeingDeleted = false;

  private readonly before = signal<GmJournalPin | null>(null);
  readonly isChanged = computed(() => {
    const before = this.before();
    return this.label().trim() !== (before?.label ?? '') || this.sign() !== (before?.sign ?? 'STAR') || this.link()?.id !== before?.link?.id
      || !isSameAudience(this.readers().audience, GM_ONLY);
  });

  private constructor(readonly mapId: string, readonly place: JournalPoint, /** The pins that were on the map already. */ public others: readonly string[]) {}

  static ofNew(mapId: string, place: JournalPoint, others: readonly string[]): WrittenPin {
    return new WrittenPin(mapId, place, others);
  }

  static of(mapId: string, pin: GmJournalPin): WrittenPin {
    const written = new WrittenPin(mapId, { x: pin.x, y: pin.y }, []);
    written.id.set(pin.id);
    written.before.set(pin);
    written.label.set(pin.label ?? '');
    written.sign.set(pin.sign);
    written.link.set(pin.link ?? null);
    return written;
  }

  /** The answer to the question was no, also after a try to delete it that seemed to fail. */
  keep(): void {
    this.asking.set(null);
    this.isBeingDeleted = false;
  }

  /** The server doesn't have it any more, but what was written stays. */
  makeNew(others: readonly string[]): void {
    this.asking.set(null);
    this.isSaving.set(false);
    this.problem.set('This pin was deleted on another device. “Save” adds it again.');
    this.id.set(null);
    this.before.set(null);
    this.others = others;
  }

  contents(): JournalPinRequest {
    return { ...this.place, label: this.label().trim() || undefined, sign: this.sign(), linkPageId: this.link()?.id };
  }

  /** As it lies on the map while it is written. */
  shown(): ReadablePin {
    return { id: this.id() ?? NEW_PIN_ID, ...this.place, label: this.label().trim() || undefined, sign: this.sign(), link: this.link() ?? undefined, audience: this.readers().audience };
  }
}

/** The closest spot at which a pin can be seen and tapped. */
export function insideEdge({ x, y }: JournalPoint): JournalPoint {
  const inside = (at: number) => Math.min(Math.max(at, EDGE), 1 - EDGE);
  return { x: inside(x), y: inside(y) };
}
