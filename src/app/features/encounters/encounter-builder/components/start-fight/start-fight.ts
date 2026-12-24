import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, linkedSignal, output, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, of, switchMap } from 'rxjs';

import { startFailedText } from '../../../../../shared/components/encounter-run/fight-refusals';
import { FightList } from '../../../../../shared/components/encounter-switcher/fight-list';
import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { SavingSpinner } from '../../../../../shared/components/saving-spinner/saving-spinner';
import { encounterFight } from '../../../encounter-fight';
import { FightLauncher } from '../../../fight-launcher.service';
import { EncounterDraft } from '../../encounter-draft';
import { EncounterSave } from '../../encounter-save';

const SAVE_FAILED = 'The fight did not start, because the encounter could not be saved.';
const SAVE_UNCONFIRMED = 'The fight did not start, because the save was not confirmed.';
const HELD_BY_CHANGE = 'Choose a version at the top before the fight.';
const HELD_BY_DELETION = 'There is no fight to start: this encounter was deleted.';

/**
 * The fight button at the foot of the builder: saves what is not saved, then opens the fight in progress, or
 * else starts one.
 */
@Component({
  selector: 'app-start-fight',
  templateUrl: './start-fight.html',
  styleUrl: './start-fight.css',
  imports: [SaveProblem, SavingSpinner],
  providers: [FightList],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartFight {
  private readonly launcher = inject(FightLauncher);
  private readonly fights = inject(FightList);
  private readonly destroyRef = inject(DestroyRef);

  readonly draft = input.required<EncounterDraft>();
  readonly saves = input.required<EncounterSave>();
  /** The id of the encounter, each time this saved it. */
  readonly saved = output<number>();

  readonly starting = signal(false);
  /** Gone once another campaign is chosen, or once a change from elsewhere comes up or is settled. */
  private readonly failure = linkedSignal({
    source: () => `${this.draft().campaignId()} ${!!this.saves().elsewhere()}`,
    computation: (): { text: string; isStart?: boolean } | null => null,
  });
  /** A start that seemed to fail says nothing once its fight turns out to be in progress. */
  readonly problem = computed(() => {
    const failure = this.failure();
    return !failure || (failure.isStart && this.fight().state === 'inProgress') ? '' : failure.text;
  });

  readonly fight = computed(() =>
    encounterFight(this.saves().encounterId(), this.draft().campaignId(), this.fights.all()));
  readonly isEmpty = computed(() => this.draft().counts().size === 0);
  readonly label = computed(() => {
    if (this.isEmpty()) return 'Add an adversary first';
    const { state, label } = this.fight();
    return state === 'inProgress' ? 'Save and open the fight' : label;
  });

  constructor() {
    effect(() => {
      const encounterId = this.saves().encounterId();
      const campaignId = this.draft().campaignId();
      if (encounterId === null) return;
      untracked(() => {
        this.fights.setCampaign(campaignId);
        this.fights.reload();
      });
    });
  }

  press(): void {
    // Set at once, so that a double click starts one fight.
    if (this.starting() || this.isEmpty()) return;
    this.starting.set(true);
    this.failure.set(null);

    // What the button said at the press is what happens: with a fight in progress, nothing is started.
    const shown = this.fight().run;
    const { encounterId, elsewhere } = this.saves();
    this.saves().settled().pipe(
      switchMap(() => this.save(encounterId() === null || this.draft().lacksPartySize())),
      switchMap(isSaved => {
        if (!isSaved) {
          const held = elsewhere();
          const unsaved = this.saves().isUnconfirmed() ? SAVE_UNCONFIRMED : SAVE_FAILED;
          this.fail({ text: held ? (held.newer ? HELD_BY_CHANGE : HELD_BY_DELETION) : unsaved });
          return of(null);
        }
        if (!shown) return this.launcher.start(encounterId()!, this.draft().campaignId(), this.draft().editedAt());
        this.launcher.open(shown);
        return of(shown);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      // The GM may have typed since, and chosen to stay when asked about that.
      next: run => {
        this.starting.set(false);
        if (!run) return;
        this.fights.add(run);
        // Before the first answer the list takes nothing in.
        this.fights.reload();
      },
      error: (error: unknown) => {
        this.fail({ text: startFailedText(this.draft().name(), error), isStart: true });
        // Only the answer may have got lost.
        this.fights.reload();
      },
    });
  }

  /** Until nothing is left to save, so that the fight is of what is on screen. False when a save failed. */
  private save(mustSend = false): Observable<boolean> {
    if (this.saves().elsewhere()) return of(false);
    if (!mustSend && !this.draft().hasUnsavedChanges()) return of(true);
    return this.saves().send().pipe(switchMap(response => {
      if (!response) return of(false);
      this.saved.emit(response.id);
      return this.save();
    }));
  }

  private fail(failure: { text: string; isStart?: boolean }): void {
    this.starting.set(false);
    this.failure.set(failure);
  }
}
