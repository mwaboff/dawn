import { Signal, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';

import { GmJournalIndex } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { JournalStore } from '../journal-store.service';
import { GameTable } from './game-table.service';

/** Whether the players see the Fear, for the GM to change. Make it in a field of the view, so that it outlives its window. */
export class FearSharing {
  private readonly journal = inject(JournalService);
  private readonly store = inject(JournalStore);
  private readonly table = inject(GameTable);

  /** Another object with each answer. */
  private readonly fear = computed(() => this.index()?.fear);
  /** The server's last word. */
  readonly isShared = linkedSignal(() => this.fear()?.shared === true);
  readonly isSaving = signal(false);
  /** What a change without a good answer was for, until the Fear has been loaded again. */
  private readonly unanswered = signal<boolean | null>(null);
  readonly isNotKnown = computed(() => this.unanswered() !== null);
  /** The last change was not made. */
  readonly hasFailed = signal(false);

  constructor(private readonly campaignId: Signal<number>, private readonly index: Signal<GmJournalIndex | null>) {
    effect(() => {
      const fear = this.fear();
      const wish = untracked(this.unanswered);
      if (!fear || wish === null) return;
      this.hasFailed.set(fear.shared !== wish);
      this.unanswered.set(null);
    });
  }

  toggle(): void {
    if (this.isSaving() || this.isNotKnown()) return;
    const wish = !this.isShared();
    this.isSaving.set(true);
    this.hasFailed.set(false);
    this.table.saves.add(this.journal.shareFear(this.campaignId(), wish)).subscribe({
      next: ({ shared }) => {
        this.isSaving.set(false);
        this.isShared.set(shared);
        this.store.reload();
      },
      error: () => {
        this.isSaving.set(false);
        this.unanswered.set(wish);
        this.store.reload();
      },
    });
  }
}
