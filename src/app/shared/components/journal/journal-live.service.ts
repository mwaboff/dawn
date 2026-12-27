import { Injectable, computed, inject, signal } from '@angular/core';

import { LiveCheck, LiveCheckState } from '../../live/live-check';
import { JournalStatus, JournalTypedLine } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';

export type JournalConnection = LiveCheckState;

/**
 * Notices when a campaign's Journal has changed for this user. Provided and started by whatever shows
 * something of the Journal.
 */
@Injectable()
export class JournalLive {
  private readonly journal = inject(JournalService);
  private readonly check = new LiveCheck<JournalStatus>({
    isKnown: (data, status) => (data as { revision: string }).revision === status.revision,
    heard: (type, data) => {
      if (type === 'line') this.lastTypedLine.set(data as JournalTypedLine);
      else if (type === 'changed') this.lastTypedLine.set(null);
    },
    lost: () => this.lastTypedLine.set(null),
  });

  readonly status = this.check.answer;
  /** Differs as soon as anything that this user may see has changed. */
  readonly revision = computed(() => this.status()?.revision ?? null);
  readonly connection = this.check.connection;
  private readonly lastTypedLine = signal<JournalTypedLine | null>(null);
  /**
   * For players: the line the GM is writing live, with each change. Null when the page as it is loaded is the
   * truth: after any other change, which may have hidden the line, and while nothing arrives.
   */
  readonly typedLine = this.lastTypedLine.asReadonly();

  start(campaignId: number): void {
    this.check.start(`journal:${campaignId}`, () => this.journal.getStatus(campaignId));
  }

  /** For whoever could not load something and tries again after the next check. */
  checkSoon(): void {
    this.check.checkSoon();
  }
}
