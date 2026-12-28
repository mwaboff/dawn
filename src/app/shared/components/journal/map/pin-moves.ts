import { Signal, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { defer, tap } from 'rxjs';

import { GmJournalPage, GmJournalPin, JournalPoint } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { isGone, isRefused } from '../../../utils/http-error.utils';
import { JournalLive } from '../journal-live.service';
import { JournalPlace } from '../journal-place';
import { JournalSharing } from '../journal-sharing';
import { JournalStore } from '../journal-store.service';
import { quoted } from '../quoted';
import { isReadersChanged } from '../readers-changed';
import { insideEdge } from './written-pin';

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
  /** The last one. Another move of the same pin has the same text. */
  readonly move?: Move;
}

/** Moves the pins of the open map. One that was let go stays there on screen, whatever the server says. */
export class PinMoves {
  private readonly store = inject(JournalStore);
  private readonly journal = inject(JournalService);
  private readonly live = inject(JournalLive);

  /** By the ID of the pin. */
  private readonly moves = signal<ReadonlyMap<string, Move>>(new Map());
  private readonly last = linkedSignal<unknown, Move | null>({ source: () => this.place.at(), computation: () => null });
  private readonly failed = computed(() => [...this.moves().values()].filter(({ problem }) => problem));
  readonly areUnsaved = computed(() => this.moves().size > 0);

  readonly notice = computed<PinNotice | null>(() => {
    const failed = this.failed();
    if (failed.length > 1) return { text: `Couldn’t save where ${failed.length} pins are now.`, canRetry: true, stays: true };
    if (failed.length === 1) {
      const [{ pin, problem }] = failed;
      if (problem === 'readers') return { text: `Not saved: who can see ${nameOf(pin)} has changed.`, canRetry: true, canUndo: true, stays: true };
      return { text: `Couldn’t save where ${nameOf(pin)} is now.`, canRetry: true, stays: true };
    }
    const last = this.last();
    return last && this.stored(last.pin.id) ? { text: `Moved ${nameOf(last.pin)}.`, canUndo: true, move: last } : null;
    // Or it would stand there anew with every change of the map.
  }, { equal: (a, b) => a?.text === b?.text && a?.move === b?.move });

  constructor(
    private readonly campaignId: Signal<number>,
    private readonly map: Signal<GmJournalPage | null>,
    private readonly place: JournalPlace,
    private readonly sharing: JournalSharing,
  ) {
    sharing.unsavedPins = () => this.moves().keys();
    effect(() => {
      // Each answer is a new object: the server can be reached again.
      if (this.live.status()) untracked(() => this.moves()).forEach(move => move.problem === 'noAnswer' && this.send(move));
    });
  }

  /** Where the GM has put a pin that the server doesn't have there yet. */
  placeOf(id: string): JournalPoint | undefined {
    return this.moves().get(id)?.to;
  }

  /** @returns whether it was moved. It can't be while the screen doesn't show who sees it. */
  move(id: string, to: JournalPoint, isUndo = false): boolean {
    const [map, pin] = [this.map(), this.stored(id)];
    if (!map || !pin?.readers || !this.sharing.isFree(map.id)) return false;
    const from = this.moves().get(id)?.pin ?? pin;
    this.last.set(null);
    this.send({ mapId: map.id, pin: from, to: insideEdge(to), readers: pin.readers, isUndo });
    return true;
  }

  /** Sends what couldn't be saved once more, as the screen shows it now. */
  retry(): void {
    this.failed().forEach(move => this.send({ ...move, readers: this.stored(move.pin.id)?.readers ?? move.readers }));
  }

  undo(): void {
    const refused = this.failed().find(({ problem }) => problem === 'readers');
    const last = this.last();
    // The server never had that one.
    if (refused) this.forget(refused.pin.id);
    else if (last) this.move(last.pin.id, last.pin, true);
  }

  forgetLast(): void {
    this.last.set(null);
  }

  forget(id: string): void {
    this.setMove(id, null);
  }

  private stored(id: string): GmJournalPin | undefined {
    return this.map()?.pins.find(pin => pin.id === id);
  }

  /** Always all of the pin, with what else is known about it by then. */
  private send(move: Move): void {
    const { mapId, pin, to, readers, isUndo } = move;
    const sent: Move = { ...move, problem: undefined };
    this.setMove(pin.id, sent);
    const isLast = () => this.moves().get(pin.id) === sent;
    const request$ = defer(() => {
      const before = this.stored(pin.id) ?? pin;
      const { label, sign, link } = before;
      return this.journal.updatePin(this.campaignId(), pin.id, { ...to, label, sign, linkPageId: link?.id, readers })
        .pipe(tap(saved => this.sharing.onPinMoved(before, saved)));
    });
    this.sharing.saves.addLatest(`pin ${pin.id}`, request$).subscribe({
      next: saved => {
        if (isLast()) {
          this.setMove(pin.id, null);
          this.last.set(isUndo ? null : sent);
        }
        this.store.showPin(mapId, saved.id, saved);
      },
      error: (error: unknown) => {
        if (!isLast()) return;
        if (isGone(error)) {
          this.forget(pin.id);
          this.store.reload();
          return;
        }
        this.setMove(pin.id, { ...sent, problem: isReadersChanged(error) ? 'readers' : isRefused(error) ? 'refused' : 'noAnswer' });
        if (isReadersChanged(error)) this.sharing.lookAgain(mapId);
        else this.live.checkSoon();
      },
    });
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
