import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { EMPTY, Observable, defer, tap } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalShown, JournalAudienceState, JournalStatus, JournalTableNote, ShowOnTableRequest } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { SaveQueue } from '../../../utils/save-queue';
import { JournalLive } from '../journal-live.service';

/**
 * What lies on the table, and for a GM the way to change that from anywhere on the page. Provided beside
 * {@link JournalLive}, by whatever shows a Journal.
 */
@Injectable()
export class GameTable {
  private readonly live = inject(JournalLive);
  private readonly journal = inject(JournalService);
  private readonly authService = inject(AuthService);
  private readonly userId = this.authService.user()?.id;
  /** All that a GM changes in this Journal, in the order they did it: "Stop" can be pressed right after "Show". */
  readonly saves = new SaveQueue(() => EMPTY, () => this.authService.user()?.id === this.userId);

  private readonly note = signal<JournalTableNote | null>(null);
  /** The server's last word. */
  readonly shown = this.note.asReadonly();
  /** The page that is on its way to the table. */
  readonly showing = signal<string | null>(null);
  readonly isStopping = signal(false);
  /** `since` of what lay on the table when the last "Stop" failed. */
  private readonly notStopped = signal<string | null>(null);
  /** What is on the table should have been taken off it. */
  readonly hasStopFailed = computed(() => this.note() !== null && this.note()?.since === this.notStopped());
  /** The revision before the GM's own last change. */
  private revisionBefore: string | null = null;

  constructor() {
    effect(() => {
      const status = this.live.status();
      untracked(() => this.onStatus(status));
    });
  }

  /** @param request with `share` only if the GM was told that everyone gets the page */
  show(campaignId: number, request: ShowOnTableRequest): Observable<GmJournalShown> {
    return defer(() => {
      this.showing.set(request.pageId);
      return this.saves.add(this.journal.showOnTable(campaignId, request)).pipe(
        tap({ next: ({ table }) => this.onChanged(table), finalize: () => this.showing.update(pageId => (pageId === request.pageId ? null : pageId)) }),
      );
    });
  }

  /** Takes the page off the table. Everyone who has it keeps it. */
  stop(campaignId: number, answered?: (isStopped: boolean) => void): void {
    if (this.isStopping()) return;
    this.isStopping.set(true);
    this.notStopped.set(null);
    this.saves.add(this.journal.clearTable(campaignId)).subscribe({
      error: () => {
        this.isStopping.set(false);
        this.notStopped.set(this.note()?.since ?? null);
        this.check(campaignId);
        answered?.(false);
      },
      complete: () => {
        this.isStopping.set(false);
        this.onChanged(null);
        answered?.(true);
      },
    });
  }

  /** Asks what is on the table after a change without an answer. If that fails too, the next status says it. */
  check(campaignId: number): void {
    this.saves.add(this.journal.getStatus(campaignId)).subscribe({
      next: ({ table }) => this.onChanged(table ?? null),
      error: () => this.live.checkSoon(),
    });
  }

  /** The server's answer about who sees what: a page that not everyone has any more has left the table. */
  onAudiences(states: readonly JournalAudienceState[]): void {
    const pageId = this.note()?.pageId;
    if (states.some(({ id, audience }) => id === pageId && audience.kind !== 'ALL')) this.onChanged(null);
  }

  private onChanged(table: JournalTableNote | null): void {
    this.revisionBefore = this.live.revision();
    this.note.set(table);
    this.live.checkSoon();
  }

  private onStatus(status: JournalStatus | null): void {
    const isFromBefore = status !== null && status.revision === this.revisionBefore;
    this.revisionBefore = null;
    // It was asked for before the GM's own change. There is only ever one such answer on its way.
    if (isFromBefore) {
      this.live.checkSoon();
      return;
    }
    this.note.set(status?.table ?? null);
  }
}
