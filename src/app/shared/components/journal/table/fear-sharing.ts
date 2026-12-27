import { DestroyRef, Injectable, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, timeout } from 'rxjs';

import { GmJournalFear } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { ANSWER_TIMEOUT_MS } from '../../../utils/save-queue';
import { isGmIndex } from '../journal-contents';
import { JournalLive } from '../journal-live.service';
import type { JournalStore } from '../journal-store.service';
import { GameTable } from './game-table.service';

/**
 * Whether the players see the Fear, for the GM to know wherever they are, and to change in the Journal.
 * Provided beside {@link GameTable} where a GM can do that.
 */
@Injectable()
export class FearSharing {
  private readonly journal = inject(JournalService);
  private readonly live = inject(JournalLive);
  private readonly table = inject(GameTable);
  private readonly destroyRef = inject(DestroyRef);

  private campaignId: number | null = null;
  /** The GM's Journal, whose lists have the Fear with them. */
  private readonly store = signal<JournalStore | null>(null);
  /** Until the Journal is opened. */
  private readonly loaded = signal<GmJournalFear | undefined>(undefined);
  private loadedFor: string | null = null;
  private loading?: Subscription;

  /** Another object with each answer. */
  private readonly fear = computed(() => {
    const store = this.store();
    if (!store) return this.loaded();
    const index = store.index();
    return isGmIndex(index) ? index.fear : undefined;
  });
  /** The server's last word. */
  readonly isShared = linkedSignal<GmJournalFear | undefined, boolean>({
    source: this.fear, computation: (fear, before) => (fear ? fear.shared : before?.value === true),
  });
  readonly isSaving = signal(false);
  /** What a change without a good answer was for, until the Fear has been loaded again. */
  private readonly unanswered = signal<boolean | null>(null);
  readonly isNotKnown = computed(() => this.unanswered() !== null);
  /** The last change was not made. */
  readonly hasFailed = signal(false);

  constructor() {
    effect(() => {
      const fear = this.fear();
      const wish = untracked(this.unanswered);
      if (!fear || wish === null) return;
      this.hasFailed.set(fear.shared !== wish);
      this.unanswered.set(null);
    });
    effect(() => {
      // Each answer is a new object, so after a failure this is tried again with each.
      const revision = this.live.status()?.revision;
      if (revision === undefined || this.store() || revision === this.loadedFor) return;
      this.loadedFor = revision;
      untracked(() => this.load());
    });
  }

  start(campaignId: number): void {
    this.campaignId = campaignId;
  }

  /** From now on that Journal loads it. */
  follow(store: JournalStore): void {
    this.loading?.unsubscribe();
    // Read now, so that it is what stays until the lists are here.
    untracked(this.isShared);
    this.store.set(store);
  }

  toggle(): void {
    if (this.campaignId === null || this.isSaving() || this.isNotKnown()) return;
    const wish = !this.isShared();
    this.isSaving.set(true);
    this.hasFailed.set(false);
    this.table.saves.add(this.journal.shareFear(this.campaignId, wish)).subscribe({
      next: ({ shared }) => {
        this.isSaving.set(false);
        this.isShared.set(shared);
        this.reload();
      },
      error: () => {
        this.isSaving.set(false);
        this.unanswered.set(wish);
        this.reload();
      },
    });
  }

  private reload(): void {
    const store = this.store();
    if (store) store.reload();
    else this.load();
  }

  private load(): void {
    if (this.campaignId === null) return;
    this.loading?.unsubscribe();
    this.loading = this.journal.getGmIndex(this.campaignId).pipe(timeout(ANSWER_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ fear }) => this.loaded.set(fear),
      error: () => {
        this.loadedFor = null;
        this.live.checkSoon();
      },
    });
  }
}
