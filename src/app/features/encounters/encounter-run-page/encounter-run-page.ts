import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, finalize, forkJoin } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EncounterRunResponse } from '../../../shared/models/encounter-run-api.model';
import { EncounterRunService } from '../../../shared/services/encounter-run.service';
import { EncounterService } from '../../../shared/services/encounter.service';
import { EncounterRunView } from '../../../shared/components/encounter-run/encounter-run-view';
import { Fights } from '../../../shared/components/encounter-run/fights';
import { CardError } from '../../../shared/components/card-error/card-error';
import { SaveProblem } from '../../../shared/components/save-problem/save-problem';
import { ENCOUNTERS_LIST_PATH, encounterEditPath, encounterRunPath } from '../encounter-routes';

function toId(value: unknown): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * `/encounters/:id/run?fight=12` shows one fight, also after it has ended, so that a reload or a
 * bookmark comes back to it. Without `fight` it moves on to the fight in progress, or offers to start
 * one. Opening an address never starts a fight.
 *
 * Campaign-free: a fight started here belongs to no campaign.
 */
@Component({
  selector: 'app-encounter-run-page',
  templateUrl: './encounter-run-page.html',
  styleUrl: './encounter-run-page.css',
  imports: [EncounterRunView, CardError, SaveProblem, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EncounterRunPage implements HoldsChanges {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly runService = inject(EncounterRunService);
  private readonly encounterService = inject(EncounterService);
  private readonly fights = inject(Fights);
  private readonly destroyRef = inject(DestroyRef);

  /** From the address: the encounter, and the fight. Null when it is not a usable id. */
  readonly id = input(null, { transform: toId });
  readonly fight = input(null, { transform: toId });

  readonly encountersListPath = ENCOUNTERS_LIST_PATH;

  private readonly runView = viewChild(EncounterRunView);

  /** Stays null for a fight from another GM's private encounter. */
  readonly encounter = signal<EncounterResponse | null>(null);
  readonly loadFailed = signal(false);
  readonly starting = signal(false);
  readonly startFailed = signal(false);

  /** Only the GM who made an encounter can edit it. The address may name another one than the fight's. */
  readonly editHref = computed(() => {
    const encounter = this.encounter();
    const runId = this.fight();
    if (runId !== null && this.fights.get(runId).run()?.encounterId !== encounter?.id) return undefined;
    return encounter && encounter.creatorId === this.authService.user()?.id ? encounterEditPath(encounter.id) : undefined;
  });

  constructor() {
    effect(() => {
      this.id();
      this.fight();
      untracked(() => this.load());
    });
  }

  canLeave(): boolean | Promise<boolean> {
    return this.runView()?.canLeave() ?? true;
  }

  load(): void {
    const encounterId = this.id();
    this.loadFailed.set(encounterId === null);
    if (encounterId === null) return;

    if (this.fight() === null) this.findFight(encounterId);
    else if (this.encounter()?.id !== encounterId) this.loadEncounterToEdit(encounterId);
  }

  onStart(encounter: EncounterResponse): void {
    if (this.starting()) return;
    this.starting.set(true);
    this.startFailed.set(false);

    this.runService.startRun(encounter.id)
      .pipe(finalize(() => this.starting.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: run => this.openFight(run, { replaceUrl: true }),
        error: () => this.startFailed.set(true),
      });
  }

  openFight(run: EncounterRunResponse, extras: { replaceUrl?: boolean } = {}): void {
    this.router.navigate([encounterRunPath(run.encounterId)], { queryParams: { fight: run.id }, ...extras });
  }

  private findFight(encounterId: number): void {
    this.encounter.set(null);

    forkJoin({
      encounter: this.encounterService.getEncounter(encounterId),
      runs: this.runService.getRuns({ status: 'ACTIVE' }),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ encounter, runs }) => {
          const active = runs.find(run => run.encounterId === encounterId);
          if (active) this.openFight(active, { replaceUrl: true });
          else this.encounter.set(encounter);
        },
        error: () => this.loadFailed.set(true),
      });
  }

  /** The fight does without it. It only decides whether there is an Edit link. */
  private loadEncounterToEdit(encounterId: number): void {
    this.encounterService.getEncounter(encounterId)
      .pipe(catchError(() => EMPTY), takeUntilDestroyed(this.destroyRef))
      .subscribe(encounter => this.encounter.set(encounter));
  }
}
