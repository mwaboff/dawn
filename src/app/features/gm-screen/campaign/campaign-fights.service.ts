import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { EMPTY, Observable, defer, tap } from 'rxjs';

import { EncounterRunResponse } from '../../../shared/models/encounter-run-api.model';
import { EncounterRunService } from '../../../shared/services/encounter-run.service';
import { onPageReturn } from '../../../shared/utils/page-return.utils';
import { GmScreenContext } from './gm-screen-context.service';

/**
 * The campaign's fights in progress, whoever started them. Provided by the campaign page, like
 * {@link GmScreenContext}. Loaded when the page opens and when the GM comes back to it.
 */
@Injectable()
export class CampaignFights {
  private readonly context = inject(GmScreenContext);
  private readonly runService = inject(EncounterRunService);

  /** Newest first, apart from those started or reopened here since. */
  readonly inProgress = signal<readonly EncounterRunResponse[]>([]);
  /** Whether marks in the fight on screen could not be saved. Its panel knows. */
  readonly hasFailedMarks = signal(false);
  /** Counts what may change the list, so that an answer from before the last change is left out. */
  private changes = 0;

  constructor() {
    effect(() => {
      if (this.context.campaignId() !== null) untracked(() => this.reload());
    });
    onPageReturn(() => this.reload());
  }

  /** The fights that were known stay when it fails. Coming back to the page tries again. */
  reload(): void {
    this.load().subscribe({ error: () => undefined });
  }

  load(): Observable<readonly EncounterRunResponse[]> {
    return defer(() => {
      const campaignId = this.context.campaignId();
      if (campaignId === null) return EMPTY;
      const change = ++this.changes;
      return this.runService.getRuns({ status: 'ACTIVE', campaignId }).pipe(
        tap(runs => {
          if (change === this.changes) this.inProgress.set(runs);
        }),
      );
    });
  }

  /** Takes in what the page learned about one fight: it was started, reopened or ended. */
  update(run: EncounterRunResponse): void {
    const isListed = this.inProgress().some(({ id }) => id === run.id);
    const isInProgress = run.status === 'ACTIVE';
    if (isListed === isInProgress) return;
    this.changes++;
    this.inProgress.update(all => (isInProgress ? [...all, run] : all.filter(({ id }) => id !== run.id)));
  }
}
