import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { EncounterResponse } from '../../shared/models/encounter-api.model';
import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { FightLauncher, startFailedText } from './fight-launcher.service';

/** "Start fight" in a list of encounters. Provided by the component that shows the list. */
@Injectable()
export class ListFightStarts {
  private readonly launcher = inject(FightLauncher);
  private readonly destroyRef = inject(DestroyRef);

  /** The encounter whose fight is on its way. */
  readonly startingId = signal<number | null>(null);
  readonly problem = signal('');

  start({ id, name, campaignId }: EncounterResponse): void {
    // One at a time, also for a double click.
    if (this.startingId() !== null) return;
    this.startingId.set(id);
    this.problem.set('');
    this.launcher.start(id, campaignId ?? undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: (error: unknown) => {
        this.startingId.set(null);
        this.problem.set(startFailedText(name, error));
      },
    });
  }
}

/** Whether "Start fight" leads to a fight of this encounter that is going on already. */
export function isFighting(encounter: EncounterResponse, runs: readonly EncounterRunResponse[]): boolean {
  return runs.some(run => run.status === 'ACTIVE' && run.encounterId === encounter.id
    && (run.campaignId ?? undefined) === (encounter.campaignId ?? undefined));
}
