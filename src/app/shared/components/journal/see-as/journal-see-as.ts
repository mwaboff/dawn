import { Signal, computed, effect, linkedSignal, signal, untracked } from '@angular/core';

import { GmJournalIndex, JournalPlayer } from '../../../models/journal-api.model';
import { namesOf } from '../audience/audience-words';
import { findPage } from '../journal-contents';
import { JOURNAL_START, JournalPlace, JournalSpot, JournalWay } from '../journal-place';
import { JournalSharing } from '../journal-sharing';
import { JournalSource } from '../journal-store.service';
import { quoted } from '../quoted';

/** Who the GM looks as, and what that began with. */
interface SeenAs {
  readonly userId: number;
  readonly name: string;
  readonly source: JournalSource;
  /** For a player who doesn't have the page that the GM had open. */
  readonly notInJournal?: string;
}

/**
 * The GM looks at the Journal as one of the players. All that is shown then comes from a second view with that
 * player as its source; this only knows who it is. Make it in a field of the GM's own view.
 */
export class JournalSeeAs {
  /** Ends when the GM's own view goes elsewhere underneath, as with the browser's Back. */
  readonly player = linkedSignal<unknown, SeenAs | null>({ source: () => this.place.at(), computation: () => null });
  /** Where the GM is in the player's Journal. */
  readonly way = signal<JournalWay>(JOURNAL_START);
  private readonly hasLeft = computed(() => {
    const [player, index] = [this.player(), this.index()];
    return player !== null && index !== null && !index.players.some(({ userId }) => userId === player.userId);
  });

  constructor(private readonly index: Signal<GmJournalIndex | null>, private readonly place: JournalPlace, sharing: JournalSharing) {
    effect(() => {
      if (!this.hasLeft()) return;
      untracked(() => {
        sharing.message.set({ text: `${this.player()!.name} isn’t a player in this campaign any more.` });
        this.stop();
      });
    });
  }

  /** @param open what the GM has open. The player's Journal opens there too, if they have it */
  start(player: JournalPlayer, open: JournalSpot): void {
    const name = nameOf(player);
    const index = this.index();
    const page = index && open.kind === 'page' ? findPage(index, open.pageId) : undefined;
    this.way.set({ at: open.kind === 'section' ? open : page ? { kind: 'page', pageId: page.id } : { kind: 'start' }, trail: [] });
    this.player.set({
      userId: player.userId, name, source: { role: 'player', as: player.userId }, notInJournal: page && `${name} can’t see ${quoted(page.title)}.`,
    });
  }

  stop(): void {
    this.player.set(null);
  }
}

/** With several characters the player's own name is the clearer one. */
function nameOf(player: JournalPlayer): string {
  const names = namesOf(player);
  return names.length === 1 ? names[0] : player.name;
}
