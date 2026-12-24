import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { startFailedText } from '../../shared/components/encounter-run/fight-refusals';
import { EncounterResponse } from '../../shared/models/encounter-api.model';
import { EncounterFight } from './encounter-fight';
import { EncounterFights } from './encounter-fights.service';
import { FightLauncher } from './fight-launcher.service';

/** The fight button of a row in a list of encounters. Provided by the component that shows the list. */
@Injectable()
export class ListFightStarts {
  private readonly launcher = inject(FightLauncher);
  private readonly fights = inject(EncounterFights);
  private readonly destroyRef = inject(DestroyRef);

  /** The encounter whose fight is on its way. */
  readonly startingId = signal<number | null>(null);
  readonly problem = signal('');

  /** Opens the fight that is in progress, or else starts one. */
  press({ id, name, campaignId }: EncounterResponse, { run }: EncounterFight): void {
    // One at a time, also for a double click.
    if (this.startingId() !== null) return;
    this.problem.set('');
    if (run) {
      this.launcher.open(run);
      return;
    }
    this.startingId.set(id);
    this.launcher.start(id, campaignId ?? undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: (error: unknown) => {
        this.startingId.set(null);
        this.problem.set(startFailedText(name, error));
        // Only the answer may have got lost.
        this.fights.reload();
      },
    });
  }
}
