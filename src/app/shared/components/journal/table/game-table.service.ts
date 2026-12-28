import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { EMPTY, Observable, defer, finalize, map, tap } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalShown, JournalAudienceState, JournalStatus, JournalTableNote, SeenStamps } from '../../../models/journal-api.model';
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
  /** Who sees what, as the server said it after the GM's last change to that. */
  readonly lastAudiences = signal<readonly JournalAudienceState[]>([]);
  /** The page that is on its way to the table. */
  readonly showing = signal<string | null>(null);
  readonly isStopping = signal(false);
  /** What the last "Stop" did not take off the table, by its `since`, or nobody knows. */
  private readonly notStopped = signal<{ readonly since: string; readonly isKnown: boolean } | null>(null);
  /** What is on the table should have been taken off it. */
  readonly stopProblem = computed<'failed' | 'notKnown' | null>(() => {
    const problem = this.notStopped();
    if (!problem || this.note()?.since !== problem.since) return null;
    return problem.isKnown ? 'failed' : 'notKnown';
  });
  /** The revision before the GM's own last change. */
  private revisionBefore: string | null = null;

  constructor() {
    effect(() => {
      const status = this.live.status();
      untracked(() => this.onStatus(status));
    });
  }

  /** @param seen shares the page too, if the GM was told that everyone gets it. Asked when the request goes out */
  show(campaignId: number, pageId: string, seen?: () => SeenStamps): Observable<GmJournalShown> {
    return defer(() => {
      this.showing.set(pageId);
      const request$ = defer(() => this.journal.showOnTable(campaignId, seen ? { pageId, share: true, seen: seen() } : { pageId }));
      return this.saves.add(request$).pipe(
        tap({ next: ({ table }) => this.onChanged(table), finalize: () => this.showing.update(shown => (shown === pageId ? null : shown)) }),
      );
    });
  }

  /**
   * Takes the page off the table. Everyone who has it keeps it.
   *
   * @param answered with null if nobody knows whether it is still there
   */
  stop(campaignId: number, answered?: (isStopped: boolean | null) => void): void {
    if (this.isStopping()) return;
    this.isStopping.set(true);
    this.notStopped.set(null);
    this.saves.add(this.journal.clearTable(campaignId)).subscribe({
      error: () => this.findOutIfStopped(campaignId, answered),
      complete: () => {
        this.isStopping.set(false);
        this.onChanged(null);
        answered?.(true);
      },
    });
  }

  /** The session has ended, and with it what was on the table. */
  onSessionEnded(): void {
    this.onChanged(null);
  }

  /** Asks what is on the table after a change without an answer. If that fails too, the next status says it. */
  check(campaignId: number): Observable<JournalTableNote | null> {
    return this.saves.add(this.journal.getStatus(campaignId)).pipe(
      map(({ table }) => table ?? null),
      tap({ next: table => this.onChanged(table), error: () => this.live.checkSoon() }),
    );
  }

  /** The server's answer about who sees what: a page that not everyone has any more has left the table. */
  onAudiences(states: readonly JournalAudienceState[]): void {
    this.lastAudiences.set(states);
    const pageId = this.note()?.pageId;
    if (states.some(({ id, audience }) => id === pageId && audience.kind !== 'ALL')) this.onChanged(null);
  }

  private findOutIfStopped(campaignId: number, answered?: (isStopped: boolean | null) => void): void {
    const since = this.note()?.since;
    const settle = (isStopped: boolean | null) => {
      if (since && !isStopped) this.notStopped.set({ since, isKnown: isStopped !== null });
      answered?.(isStopped);
    };
    this.check(campaignId).pipe(finalize(() => this.isStopping.set(false))).subscribe({
      next: table => settle(table === null || table.since !== since),
      error: () => settle(null),
    });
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
    if (status) this.notStopped.update(problem => problem && { ...problem, isKnown: true });
  }
}
