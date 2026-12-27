import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout } from 'rxjs';

import { JournalStatus } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { onPageReturn } from '../../utils/page-return.utils';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';

const CHECK_EVERY_MS = 10_000;

/** With `failing` it goes on trying. The other two have stopped. */
export type JournalConnection = 'live' | 'failing' | 'signedOut' | 'gone';

const STOPPED_BY: Partial<Record<number, JournalConnection>> = { 401: 'signedOut', 404: 'gone' };

/**
 * Notices when a campaign's Journal has changed for this user. Provided and started by whatever shows
 * something of the Journal.
 */
@Injectable()
export class JournalLive {
  private readonly journal = inject(JournalService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly lastStatus = signal<JournalStatus | null>(null);
  readonly status = this.lastStatus.asReadonly();
  /** Differs as soon as anything that this user may see has changed. */
  readonly revision = computed(() => this.status()?.revision ?? null);
  readonly connection = signal<JournalConnection>('live');

  private campaignId: number | null = null;
  private isChecking = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    onPageReturn(() => {
      // Signing in again happens in another tab, so that is worth another try.
      if (this.connection() !== 'gone') this.check();
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.timer));
  }

  start(campaignId: number): void {
    this.campaignId = campaignId;
    this.check();
  }

  private check(): void {
    if (this.campaignId === null || this.isChecking) return;

    clearTimeout(this.timer);
    this.isChecking = true;
    this.journal.getStatus(this.campaignId)
      .pipe(timeout(ANSWER_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: status => {
          this.lastStatus.set(status);
          this.onAnswer('live');
        },
        error: (error: unknown) => {
          this.onAnswer((error instanceof HttpErrorResponse && STOPPED_BY[error.status]) || 'failing');
        },
      });
  }

  private onAnswer(connection: JournalConnection): void {
    this.isChecking = false;
    this.connection.set(connection);
    if (connection !== 'live' && connection !== 'failing') return;

    this.timer = setTimeout(() => {
      // Nobody is looking. The next check is when they come back.
      if (!document.hidden) this.check();
    }, CHECK_EVERY_MS);
  }
}
