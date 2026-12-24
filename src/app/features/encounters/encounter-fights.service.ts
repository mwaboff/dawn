import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, switchMap } from 'rxjs';

import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { EncounterRunService } from '../../shared/services/encounter-run.service';
import { onPageReturn } from '../../shared/utils/page-return.utils';

/**
 * The GM's own fights, or a campaign's, for the buttons that start and open them. Loaded again when the GM
 * comes back to the page. What was known stays when that fails. Provided by the component with the buttons.
 */
@Injectable()
export class EncounterFights {
  private readonly runService = inject(EncounterRunService);
  private readonly known = signal<readonly EncounterRunResponse[]>([]);
  /** Newest first, in progress and ended. */
  readonly runs = this.known.asReadonly();

  private asked?: { campaignId: number | undefined };
  private readonly requests = new Subject<number | undefined>();

  constructor() {
    this.requests.pipe(
      // Only the newest answer counts.
      switchMap(campaignId => this.runService.getRuns({ campaignId }).pipe(catchError(() => EMPTY))),
      takeUntilDestroyed(),
    ).subscribe(runs => this.known.set(runs));
    onPageReturn(() => this.reload());
  }

  /** Without a campaign, the GM's own fights. */
  load(campaignId?: number): void {
    this.asked = { campaignId };
    this.reload();
  }

  reload(): void {
    if (this.asked) this.requests.next(this.asked.campaignId);
  }

  /** Takes in a fight that was just started, also if loading it fails. */
  add(run: EncounterRunResponse): void {
    this.known.update(runs => [run, ...runs.filter(({ id }) => id !== run.id)]);
    this.reload();
  }

  remove(runId: number): void {
    this.known.update(runs => runs.filter(({ id }) => id !== runId));
  }
}
