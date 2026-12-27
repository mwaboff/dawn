import { HttpErrorResponse } from '@angular/common/http';
import { Signal, computed, effect, inject, linkedSignal, untracked } from '@angular/core';
import { Observable, defer, switchMap } from 'rxjs';

import { GmJournalIndex, GmJournalPage, GmJournalPin, JournalPoint } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { EscapeStack } from '../../../services/escape-stack.service';
import { ChangeKeeper, UnsavedChanges } from '../../../services/unsaved-changes.service';
import { JournalLive } from '../journal-live.service';
import { JournalPlace } from '../journal-place';
import { JournalSharing } from '../journal-sharing';
import { JournalStore } from '../journal-store.service';
import { quoted } from '../quoted';
import { READERS_OF_HIDDEN_PAGE, isReadersChanged } from '../readers-changed';
import { ReadablePin } from './map-pin';
import { PinMoves, statusOf } from './pin-moves';
import { WrittenPin, insideEdge } from './written-pin';

/**
 * What the GM does with the pins of the open map: sets, changes and deletes them, and moves them with {@link PinMoves}.
 * What was written or moved stays on screen until the server has it. Make it in a field of the view.
 */
export class PinWriting implements ChangeKeeper {
  private readonly store = inject(JournalStore);
  private readonly journal = inject(JournalService);
  private readonly live = inject(JournalLive);

  /** The open map, if its pins can be changed. */
  readonly map = computed(() => (this.mayWrite() && this.page()?.kind === 'MAP' ? this.page() : null));
  /** The next tap on the map is the place of a new pin, or the new one of a pin that is there. */
  readonly placing = linkedSignal<unknown, { readonly pin: GmJournalPin | null } | null>({ source: () => this.place.at(), computation: () => null });
  /** The pin in the window. */
  readonly written = linkedSignal<unknown, WrittenPin | null>({ source: () => this.place.at(), computation: () => null });

  /** The pins of the open map where the GM has put them, with what they are writing now. */
  readonly pins = computed<readonly ReadablePin[]>(() => {
    const written = this.written();
    const pins = this.map()?.pins.map(pin => {
      if (pin.id === written?.id()) return { ...pin, ...written.shown(), audience: pin.audience };
      return { ...pin, ...this.moves.placeOf(pin.id) };
    }) ?? [];
    // First of all, because the first ones get room for their sign and label.
    return written && !written.id() ? [written.shown(), ...pins] : pins;
  });

  /** After a line that who can see a pin has changed, that has to be on the screen first. */
  readonly isLooking = computed(() => {
    const map = this.map();
    return map !== null && !this.sharing.isFree(map.id);
  });

  readonly moves: PinMoves;

  constructor(
    private readonly campaignId: Signal<number>,
    private readonly page: Signal<GmJournalPage | null>,
    readonly index: Signal<GmJournalIndex | null>,
    private readonly mayWrite: Signal<boolean>,
    private readonly place: JournalPlace,
    readonly sharing: JournalSharing,
  ) {
    this.moves = new PinMoves(campaignId, this.map, place, sharing);
    inject(UnsavedChanges).watch(this);
    const escapes = inject(EscapeStack);
    effect(onCleanup => {
      if (this.placing()) onCleanup(escapes.add(() => this.placing.set(null)));
    });
    effect(() => {
      const [map, written] = [this.map(), this.written()];
      const id = written?.id();
      if (map?.id !== written?.mapId || !id || map?.pins.some(pin => pin.id === id)) return;
      untracked(() => {
        if (written!.isBeingDeleted) this.finish(written!);
        else written!.makeNew(map!.pins.map(pin => pin.id));
      });
    });
  }

  /** The pin as the server has it, by its ID. */
  stored(id: string): GmJournalPin | undefined {
    return this.map()?.pins.find(pin => pin.id === id);
  }

  /** Whether the screen shows who sees the pin, as whoever changes it has to know. */
  canChange(id: string): boolean {
    const map = this.map();
    return map !== null && this.sharing.isFree(map.id) && this.stored(id)?.readers !== undefined;
  }

  /** @param pin the one to move. Without it a new one is set */
  startPlacing(pin: ReadablePin | null = null): void {
    this.moves.forgetLast();
    this.placing.set({ pin: pin && this.stored(pin.id)! });
  }

  /** Where the GM has tapped. */
  setPlace(spot: JournalPoint): void {
    const [map, placing] = [this.map(), this.placing()];
    if (!map || !placing) return;
    if (!placing.pin) {
      this.written.set(WrittenPin.ofNew(map.id, insideEdge(spot), map.pins.map(({ id }) => id)));
    } else if (this.stored(placing.pin.id) && !this.moves.move(placing.pin.id, spot)) {
      // Who sees it is being saved. The GM can tap again.
      return;
    }
    this.placing.set(null);
  }

  edit(pin: ReadablePin): void {
    const [map, stored] = [this.map(), this.stored(pin.id)];
    if (map && stored) this.written.set(WrittenPin.of(map.id, { ...stored, x: pin.x, y: pin.y }));
  }

  close(): void {
    this.written.set(null);
  }

  /** Whether "Save" can be pressed now. */
  readonly canSave = computed(() => {
    const [map, written] = [this.map(), this.written()];
    if (!map || !written || written.isSaving()) return false;
    const id = written.id();
    if (id) return this.canChange(id);
    return written.readers().audience.kind === 'GM' || this.sharing.isFree(map.id);
  });

  save(): void {
    const [map, written] = [this.map(), this.written()];
    if (!map || !written || !this.canSave()) return;
    const id = written.id();
    const request$ = id
      ? this.journal.updatePin(this.campaignId(), id, { ...written.contents(), readers: this.stored(id)!.readers })
      : this.addOnce(map, written);
    written.isBeingDeleted = false;
    this.begin(written);
    this.sharing.saves.add(request$).subscribe({
      next: pin => {
        this.finish(written);
        this.moves.forget(pin.id);
        this.store.showPin(map.id, pin.id, pin);
        const { audience, opensMap } = written.readers();
        if (!id && audience.kind !== 'GM') this.sharing.choose({ ...map, pins: [...map.pins, pin] }, pin.id, audience, opensMap);
      },
      error: (error: unknown) => this.onFailed(written, error),
    });
  }

  delete(): void {
    const written = this.written();
    const id = written?.id();
    if (!written || !id || written.isSaving()) return;
    const isDone = () => {
      this.finish(written);
      this.moves.forget(id);
      this.store.showPin(written.mapId, id, null);
    };
    written.isBeingDeleted = true;
    this.begin(written);
    this.sharing.saves.add(this.journal.deletePin(this.campaignId(), id)).subscribe({
      complete: isDone,
      error: (error: unknown) => {
        if (statusOf(error) === 404) {
          isDone();
          return;
        }
        written.isSaving.set(false);
        written.problem.set('Couldn’t delete this pin.');
        // The server may have done it all the same.
        this.live.checkSoon();
      },
    });
  }

  isSaving(): boolean {
    return this.sharing.saves.isBusy();
  }

  unsavedText(): string {
    const isWriting = this.written()?.isChanged() || this.written()?.isSaving();
    return isWriting || this.moves.areUnsaved() ? 'a pin on the Journal’s map' : '';
  }

  /** After an answer that was lost it looks for the pin first: nothing else lies on exactly the same spot. */
  private addOnce(map: GmJournalPage, written: WrittenPin): Observable<GmJournalPin> {
    const contents = written.contents();
    const add$ = this.journal.addPin(this.campaignId(), map.id, contents);
    if (!written.mayBeStored) return add$;
    return defer(() => this.journal.getGmPage(this.campaignId(), map.id)).pipe(switchMap(({ pins }) => {
      const there = pins.find(({ id, x, y }) => x === contents.x && y === contents.y && !written.others.includes(id));
      return there ? this.journal.updatePin(this.campaignId(), there.id, { ...contents, readers: READERS_OF_HIDDEN_PAGE }) : add$;
    }));
  }

  private begin(written: WrittenPin): void {
    written.isSaving.set(true);
    written.problem.set(null);
    written.mustLook.set(false);
  }

  private finish(written: WrittenPin): void {
    written.isSaving.set(false);
    if (this.written() === written) this.written.set(null);
  }

  private onFailed(written: WrittenPin, error: unknown): void {
    written.isSaving.set(false);
    const status = statusOf(error);
    const fields = fieldErrorsOf(error);
    if (isReadersChanged(error)) {
      written.mustLook.set(true);
      written.problem.set('Not saved: who can see this pin has changed.');
      this.sharing.lookAgain(written.mapId);
    } else if (fields['pins']) {
      written.problem.set('This map is full. Delete a pin first.');
    } else if (fields['linkPageId']) {
      written.problem.set(`${quoted(written.link()!.title)} was deleted, so the pin can’t lead there.`);
      written.link.set(null);
      this.store.reload();
    } else if (status === 404) {
      this.store.reload();
    } else {
      written.mayBeStored ||= status === 0 || status >= 500;
      written.problem.set('Couldn’t save this pin. Nothing you wrote is lost.');
    }
  }
}

function fieldErrorsOf(error: unknown): Record<string, string | undefined> {
  return (error instanceof HttpErrorResponse && (error.error as { fieldErrors?: Record<string, string> } | null)?.fieldErrors) || {};
}
