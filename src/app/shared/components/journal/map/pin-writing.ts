import { HttpErrorResponse } from '@angular/common/http';
import { Signal, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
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
import { WrittenPin, insideEdge } from './written-pin';

/** A pin that was let go somewhere else, until the server has it there. */
interface Move {
  readonly mapId: string;
  /** As it was before. */
  readonly pin: GmJournalPin;
  readonly to: JournalPoint;
  /** Those that the screen showed when the GM moved it. */
  readonly readers: string;
  /** Back to where it was. That needs no way back of its own. */
  readonly isUndo?: boolean;
  readonly problem?: 'noAnswer' | 'refused' | 'readers';
}

/** Something to say about pins that were moved. */
export interface PinNotice {
  readonly text: string;
  readonly canRetry?: boolean;
  readonly canUndo?: boolean;
  /** Something is still to be done, so it doesn't go by itself. */
  readonly stays?: boolean;
}

/**
 * What the GM does with the pins of the open map: sets, moves, changes and deletes them. What was written or moved
 * stays on screen until the server has it. Make it in a field of the view.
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

  /** By the ID of the pin. */
  private readonly moves = signal<ReadonlyMap<string, Move>>(new Map());
  private readonly lastMove = linkedSignal<unknown, Move | null>({ source: () => this.place.at(), computation: () => null });

  /** The pins of the open map where the GM has put them, with what they are writing now. */
  readonly pins = computed<readonly ReadablePin[]>(() => {
    const written = this.written();
    const pins = this.map()?.pins.map(pin => {
      if (pin.id === written?.id()) return { ...pin, ...written.shown(), audience: pin.audience };
      return { ...pin, ...this.moves().get(pin.id)?.to };
    }) ?? [];
    // First of all, because the first ones get room for their sign and label.
    return written && !written.id() ? [written.shown(), ...pins] : pins;
  });

  readonly notice = computed<PinNotice | null>(() => {
    const failed = [...this.moves().values()].filter(({ problem }) => problem);
    if (failed.length > 1) return { text: `Couldn’t save where ${failed.length} pins are now.`, canRetry: true, stays: true };
    if (failed.length === 1) {
      const [{ pin, problem }] = failed;
      if (problem === 'readers') return { text: `Not saved: who can see ${nameOf(pin)} has changed.`, canRetry: true, canUndo: true, stays: true };
      return { text: `Couldn’t save where ${nameOf(pin)} is now.`, canRetry: true, stays: true };
    }
    const moved = this.lastMove();
    return moved && { text: `Moved ${nameOf(moved.pin)}.`, canUndo: true };
  });
  /** After {@link notice} has said that who can see a pin has changed, that has to be on the screen first. */
  readonly isLooking = computed(() => {
    const map = this.map();
    return map !== null && !this.sharing.isFree(map.id);
  });

  constructor(
    private readonly campaignId: Signal<number>,
    private readonly page: Signal<GmJournalPage | null>,
    readonly index: Signal<GmJournalIndex | null>,
    private readonly mayWrite: Signal<boolean>,
    private readonly place: JournalPlace,
    readonly sharing: JournalSharing,
  ) {
    inject(UnsavedChanges).watch(this);
    const escapes = inject(EscapeStack);
    effect(onCleanup => {
      if (this.placing()) onCleanup(escapes.add(() => this.placing.set(null)));
    });
    effect(() => {
      // Each answer is a new object: the server can be reached again.
      if (this.live.status()) untracked(() => this.moves()).forEach(move => move.problem === 'noAnswer' && this.send(move));
    });
    effect(() => {
      const [map, written] = [this.map(), this.written()];
      const id = written?.id();
      if (map?.id !== written?.mapId || !id || map?.pins.some(pin => pin.id === id)) return;
      untracked(() => {
        written!.makeNew(map!.pins.map(pin => pin.id));
        written!.isSaving.set(false);
        written!.problem.set('This pin was deleted on another device. “Done” adds it again.');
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
    this.lastMove.set(null);
    this.placing.set({ pin: pin && this.stored(pin.id)! });
  }

  /** Where the GM has tapped. */
  setPlace(spot: JournalPoint): void {
    const [map, placing] = [this.map(), this.placing()];
    if (!map || !placing) return;
    if (!placing.pin) {
      this.written.set(WrittenPin.ofNew(map.id, insideEdge(spot), map.pins.map(({ id }) => id)));
    } else if (this.stored(placing.pin.id) && !this.move(placing.pin, spot)) {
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

  /** @returns whether it was moved */
  move({ id }: Pick<GmJournalPin, 'id'>, to: JournalPoint, isUndo = false): boolean {
    const [map, pin] = [this.map(), this.stored(id)];
    if (!map || !pin?.readers || !this.canChange(id)) return false;
    const from = this.moves().get(id)?.pin ?? pin;
    this.lastMove.set(null);
    this.send({ mapId: map.id, pin: from, to: insideEdge(to), readers: pin.readers, isUndo });
    return true;
  }

  /** Sends what couldn't be saved once more, as the screen shows it now. */
  retry(): void {
    this.failedMoves().forEach(move => {
      const readers = this.stored(move.pin.id)?.readers ?? move.readers;
      this.send({ ...move, readers });
    });
  }

  undoMove(): void {
    const refused = this.failedMoves().find(({ problem }) => problem === 'readers');
    const moved = this.lastMove();
    // The server never had that one.
    if (refused) this.forget(refused.pin.id);
    else if (moved) this.move(moved.pin, moved.pin, true);
  }

  forgetLastMove(): void {
    this.lastMove.set(null);
  }

  /** Whether "Done" can be pressed now. */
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
    this.begin(written);
    this.sharing.saves.add(request$).subscribe({
      next: pin => {
        this.finish(written);
        this.forget(pin.id);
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
      this.forget(id);
      this.store.showPin(written.mapId, id, null);
    };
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
      },
    });
  }

  isSaving(): boolean {
    return this.sharing.saves.isBusy();
  }

  unsavedText(): string {
    const isWriting = this.written()?.isChanged() || this.written()?.isSaving();
    return isWriting || this.moves().size > 0 ? 'a pin on the Journal’s map' : '';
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

  private failedMoves(): Move[] {
    return [...this.moves().values()].filter(({ problem }) => problem);
  }

  /** Always all of the pin, with what else is known about it by then. */
  private send(move: Move): void {
    const { mapId, pin, to, readers, isUndo } = move;
    const sent: Move = { ...move, problem: undefined };
    this.setMove(pin.id, sent);
    const isLast = () => this.moves().get(pin.id) === sent;
    const request$ = defer(() => {
      const { label, sign, link } = this.stored(pin.id) ?? pin;
      return this.journal.updatePin(this.campaignId(), pin.id, { ...to, label, sign, linkPageId: link?.id, readers });
    });
    this.sharing.saves.addLatest(`pin ${pin.id}`, request$).subscribe({
      next: saved => {
        if (isLast()) {
          this.setMove(pin.id, null);
          this.lastMove.set(isUndo ? null : sent);
        }
        this.store.showPin(mapId, saved.id, saved);
      },
      error: (error: unknown) => {
        if (!isLast()) return;
        const status = statusOf(error);
        if (status === 404) {
          this.forget(pin.id);
          this.store.reload();
          return;
        }
        this.setMove(pin.id, { ...sent, problem: isReadersChanged(error) ? 'readers' : status >= 400 && status < 500 ? 'refused' : 'noAnswer' });
        if (isReadersChanged(error)) this.sharing.lookAgain(mapId);
        else this.live.checkSoon();
      },
    });
  }

  private forget(id: string): void {
    this.setMove(id, null);
  }

  private setMove(id: string, move: Move | null): void {
    this.moves.update(before => {
      const moves = new Map(before);
      if (move) moves.set(id, move);
      else moves.delete(id);
      return moves;
    });
  }
}

function nameOf(pin: GmJournalPin): string {
  return pin.label ? quoted(pin.label) : 'the pin';
}

function statusOf(error: unknown): number {
  return error instanceof HttpErrorResponse ? error.status : 0;
}

function fieldErrorsOf(error: unknown): Record<string, string | undefined> {
  return (error instanceof HttpErrorResponse && (error.error as { fieldErrors?: Record<string, string> } | null)?.fieldErrors) || {};
}
