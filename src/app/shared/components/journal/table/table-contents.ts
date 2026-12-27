import { DestroyRef, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, timeout } from 'rxjs';

import { JournalTable } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { ANSWER_TIMEOUT_MS } from '../../../utils/save-queue';
import { JournalLive } from '../journal-live.service';
import { JournalSource } from '../journal-store.service';
import { readAlong } from '../session/read-along';
import { GameTable } from './game-table.service';

/** As many as the server sends. */
const LAST_LINES = 3;

/**
 * All of what players see on the table: the page, the last lines and the Fear. It is loaded while somebody looks,
 * and again when something has changed or could not be loaded. Make it in a field of the view.
 */
export class TableContents {
  private readonly journal = inject(JournalService);
  private readonly live = inject(JournalLive);
  private readonly table = inject(GameTable);
  private readonly destroyRef = inject(DestroyRef);

  private readonly loaded = signal<JournalTable | null>(null);
  readonly hasFailed = signal(false);
  /** Only as long as it lies on the table: what was taken back must not wait for the next load. */
  readonly page = computed(() => {
    const page = this.loaded()?.page;
    return page && page.id === this.table.shown()?.pageId ? page : null;
  });
  private readonly read = readAlong(computed(() => this.loaded()?.lines ?? []), this.live.typedLine);
  readonly lines = computed(() => this.read().slice(-LAST_LINES));
  /** Those in the texts of the lines, for their size. */
  readonly pictures = computed(() => this.loaded()?.pictures ?? []);
  readonly fear = computed(() => this.loaded()?.fear);
  /** Something is on the table, and it is not here yet. */
  readonly isLoading = computed(() => this.table.shown() !== null && this.page() === null && !this.hasFailed());

  /** The revision that was known when it was loaded last. */
  private loadedFor: string | null = null;
  private loading?: Subscription;

  /** @param isNeeded somebody looks. Never for a GM, who has no table of their own */
  constructor(private readonly campaignId: Signal<number>, private readonly source: Signal<JournalSource>, private readonly isNeeded: Signal<boolean>) {
    effect(() => {
      // Each answer is a new object, so after a failure this is tried again with each.
      const revision = this.live.status()?.revision;
      if (!this.isNeeded()) {
        untracked(() => this.forget());
        return;
      }
      if (revision === undefined) return;
      untracked(() => {
        if (revision === this.loadedFor && !this.hasFailed()) return;
        this.loadedFor = revision;
        this.load();
      });
    });
  }

  /** Something of it can be taken back while nobody looks, and must not be there again when somebody does. */
  private forget(): void {
    this.loading?.unsubscribe();
    this.loadedFor = null;
    this.loaded.set(null);
    this.hasFailed.set(false);
  }

  load(): void {
    const source = this.source();
    this.loading?.unsubscribe();
    this.loading = this.journal.getTable(this.campaignId(), source.role === 'player' ? source.as : undefined).pipe(timeout(ANSWER_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: table => {
        this.loaded.set(table);
        this.hasFailed.set(false);
      },
      error: () => {
        this.hasFailed.set(true);
        this.live.checkSoon();
      },
    });
  }
}
