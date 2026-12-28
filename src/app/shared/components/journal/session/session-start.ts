import { Signal, effect, inject, signal, untracked } from '@angular/core';

import { GmJournalIndex } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { SaveQueue } from '../../../utils/save-queue';
import { runningSession } from '../journal-contents';
import { JournalPlace } from '../journal-place';
import { JournalStore } from '../journal-store.service';
import { toDay } from './session-days';

/** Starts tonight's session and leads to its page. One that was still running ends with that. Make it in a field of the view. */
export class SessionStart {
  private readonly store = inject(JournalStore);
  private readonly journal = inject(JournalService);

  private readonly starting = signal(false);
  /** The number that was asked for without a good answer. It is asked for again, so that there is no second session. */
  readonly failed = signal<number | null>(null);
  /** Its field gets the cursor, once. */
  isJustStarted = false;

  constructor(
    private readonly campaignId: Signal<number>,
    private readonly index: Signal<GmJournalIndex | null>,
    private readonly place: JournalPlace,
    private readonly saves: SaveQueue,
  ) {
    effect(() => {
      // It had arrived after all.
      const index = this.index();
      if (index && runningSession(index)?.session?.number === untracked(this.failed)) this.failed.set(null);
    });
  }

  start(): void {
    const number = this.failed() ?? this.index()?.nextSessionNumber;
    if (number === undefined || this.starting()) return;
    this.starting.set(true);
    this.saves.add(this.journal.startSession(this.campaignId(), { number, date: toDay(new Date()) })).subscribe({
      next: page => {
        this.starting.set(false);
        this.failed.set(null);
        this.isJustStarted = true;
        this.store.showSaved(page, true);
        this.place.go({ kind: 'page', pageId: page.id });
      },
      error: () => {
        this.starting.set(false);
        this.failed.set(number);
        this.store.reload();
      },
    });
  }
}
