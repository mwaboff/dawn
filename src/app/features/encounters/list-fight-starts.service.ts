import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { startFailedText } from '../../shared/components/encounter-run/fight-refusals';
import { FightList } from '../../shared/components/encounter-switcher/fight-list';
import { EncounterResponse } from '../../shared/models/encounter-api.model';
import { EncounterFight, encounterFight } from './encounter-fight';
import { FightLauncher } from './fight-launcher.service';

/** The fight button of a row in a list of encounters. Provided by the component that shows the list. */
@Injectable()
export class ListFightStarts {
  private readonly launcher = inject(FightLauncher);
  private readonly fights = inject(FightList);
  private readonly destroyRef = inject(DestroyRef);

  /** The encounter whose fight is on its way. */
  readonly startingId = signal<number | null>(null);
  private readonly failure = signal<{ encounter: EncounterResponse; text: string } | null>(null);
  /** A start that seemed to fail says nothing once its fight turns out to be in progress. */
  readonly problem = computed(() => {
    const failure = this.failure();
    if (!failure) return '';
    const { id, campaignId } = failure.encounter;
    return encounterFight(id, campaignId, this.fights.all()).run ? '' : failure.text;
  });

  /** Opens the fight that is in progress, or else starts one. */
  press(encounter: EncounterResponse, { run }: EncounterFight): void {
    const { id, name, campaignId, lastModifiedAt } = encounter;
    // One at a time, also for a double click.
    if (this.startingId() !== null) return;
    this.failure.set(null);
    if (run) {
      this.launcher.open(run);
      return;
    }
    this.startingId.set(id);
    this.launcher.start(id, campaignId ?? undefined, lastModifiedAt).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: (error: unknown) => {
        this.startingId.set(null);
        this.failure.set({ encounter, text: startFailedText(name, error) });
        // Only the answer may have got lost.
        this.fights.reload();
      },
    });
  }
}
