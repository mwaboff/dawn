import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, catchError, map, of, switchMap } from 'rxjs';

import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { SavingSpinner } from '../../../../../shared/components/saving-spinner/saving-spinner';
import { EncounterRunService } from '../../../../../shared/services/encounter-run.service';
import { FightLauncher, startFailedText } from '../../../fight-launcher.service';
import { EncounterDraft } from '../../encounter-draft';
import { EncounterSave } from '../../encounter-save';

const SAVE_FAILED = 'The fight did not start, because the encounter could not be saved.';

/** "Start fight" at the foot of the fight: saves what is not saved, then starts and opens the fight. */
@Component({
  selector: 'app-start-fight',
  templateUrl: './start-fight.html',
  styleUrl: './start-fight.css',
  imports: [SaveProblem, SavingSpinner],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartFight {
  private readonly launcher = inject(FightLauncher);
  private readonly runService = inject(EncounterRunService);
  private readonly destroyRef = inject(DestroyRef);

  readonly draft = input.required<EncounterDraft>();
  readonly saves = input.required<EncounterSave>();
  /** The id of the encounter, each time this saved it. */
  readonly saved = output<number>();

  readonly starting = signal(false);
  readonly problem = signal('');

  /** The fights of this encounter's campaign, or those without one, to say what a press leads to. */
  private readonly runs = rxResource({
    params: () => ({ encounterId: this.saves().encounterId(), campaignId: this.draft().campaignId() }),
    stream: ({ params: { encounterId, campaignId } }) => encounterId === null ? of([]) : this.runService.getRuns({ campaignId }).pipe(
      map(runs => runs.filter(run => run.encounterId === encounterId && (run.campaignId ?? undefined) === campaignId)),
      // Without them the button says "Start fight", and the server still gives the fight that is in progress.
      catchError(() => of([])),
    ),
  });

  /** Where this encounter's fight stands: none yet, one in progress, or one that ended. */
  readonly state = computed(() => {
    const runs = this.runs.value() ?? [];
    if (runs.some(run => run.status === 'ACTIVE')) return 'live';
    return runs.length ? 'ended' : 'none';
  });
  readonly isEmpty = computed(() => this.draft().counts().size === 0);
  readonly label = computed(() => {
    if (this.isEmpty()) return 'Add an adversary first';
    return { live: 'Save and open the fight', ended: 'Start again', none: 'Start fight' }[this.state()];
  });

  start(): void {
    // Set at once, so that a double click starts one fight.
    if (this.starting() || this.isEmpty()) return;
    this.starting.set(true);
    this.problem.set('');

    const { encounterId, saving } = this.saves();
    const onItsWay$ = saving() ? this.saves().pending() : of(null);
    onItsWay$.pipe(
      switchMap(() => this.save(encounterId() === null || this.draft().lacksPartySize())),
      switchMap(isSaved => {
        if (!isSaved) {
          this.fail(SAVE_FAILED);
          return of(null);
        }
        return this.launcher.start(encounterId()!, this.draft().campaignId());
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      // The GM may have typed since, and chosen to stay when asked about that.
      next: () => this.starting.set(false),
      error: (error: unknown) => this.fail(startFailedText(this.draft().name(), error)),
    });
  }

  /** Until nothing is left to save, so that the fight is of what is on screen. False when a save failed. */
  private save(mustSend = false): Observable<boolean> {
    if (!mustSend && !this.draft().hasUnsavedChanges()) return of(true);
    return this.saves().send().pipe(switchMap(response => {
      if (!response) return of(false);
      this.saved.emit(response.id);
      return this.save();
    }));
  }

  private fail(problem: string): void {
    this.starting.set(false);
    this.problem.set(problem);
  }
}
