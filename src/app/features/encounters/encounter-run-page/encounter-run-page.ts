import { ChangeDetectionStrategy, Component, DestroyRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { DiceRollerService } from '../../../core/services/dice-roller.service';
import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EncounterRunResponse } from '../../../shared/models/encounter-run-api.model';
import { EncounterRunService } from '../../../shared/services/encounter-run.service';
import { EncounterService } from '../../../shared/services/encounter.service';
import { FightStarter } from '../../../shared/components/encounter-run/fight-starter';
import { Fights } from '../../../shared/components/encounter-run/fights';
import { EncounterSwitcher } from '../../../shared/components/encounter-switcher/encounter-switcher';
import { FightList } from '../../../shared/components/encounter-switcher/fight-list';
import { DiceRoller } from '../../../shared/components/dice-roller/dice-roller';
import { ScreenLayout } from '../../../shared/services/screen-layout.service';
import { CardError } from '../../../shared/components/card-error/card-error';
import { SaveProblem } from '../../../shared/components/save-problem/save-problem';
import { ENCOUNTERS_LIST_PATH, ENCOUNTER_NEW_PATH, encounterEditPath, encounterRunPath } from '../encounter-routes';
import { FightLauncher } from '../fight-launcher.service';
import { RunPageFights } from './run-page-fights.service';

function toId(value: unknown): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * `/encounters/:id/run?fight=12` shows one fight, also after it has ended, so that a reload or a
 * bookmark comes back to it. Without `fight` it moves on to the fight in progress, or offers to start
 * one. Opening an address never starts a fight.
 *
 * A fight started from an address belongs to no campaign. A campaign's fight goes on to the GM screen, if the
 * GM still runs that campaign.
 */
@Component({
  selector: 'app-encounter-run-page',
  templateUrl: './encounter-run-page.html',
  styleUrl: './encounter-run-page.css',
  imports: [EncounterSwitcher, CardError, DiceRoller, SaveProblem, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: FightList, useClass: RunPageFights }],
})
export class EncounterRunPage implements HoldsChanges {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly runService = inject(EncounterRunService);
  private readonly encounterService = inject(EncounterService);
  private readonly fights = inject(Fights);
  private readonly starter = inject(FightStarter);
  private readonly fightList = inject(FightList);
  private readonly launcher = inject(FightLauncher);
  protected readonly dice = inject(DiceRollerService);
  protected readonly isPhone = inject(ScreenLayout).isPhone;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  /** From the address: the encounter, and the fight. Null when it is not a usable id. */
  readonly id = input(null, { transform: toId });
  readonly fight = input(null, { transform: toId });

  readonly encountersListPath = ENCOUNTERS_LIST_PATH;
  readonly newPath = ENCOUNTER_NEW_PATH;
  readonly listPath = ENCOUNTERS_LIST_PATH;
  readonly editPath = encounterEditPath;

  private readonly switcher = viewChild(EncounterSwitcher);

  /** The encounter to start a fight of. */
  readonly encounter = signal<EncounterResponse | null>(null);
  readonly loadFailed = signal(false);
  readonly starting = signal(false);
  readonly startFailed = signal(false);

  /** Only the GM who made an encounter can edit it. */
  readonly editHref = computed(() => {
    const encounter = this.encounter();
    return encounter && encounter.creatorId === this.authService.user()?.id ? encounterEditPath(encounter.id) : undefined;
  });

  private readonly run = computed(() => {
    const runId = this.fight();
    return runId === null ? null : this.fights.get(runId).run();
  });
  /** The campaign of the fight on screen, if it has one. Null until the fight has loaded. */
  private readonly campaignId = computed(() => this.run() && this.run()?.campaignId);

  constructor() {
    effect(() => {
      this.id();
      this.fight();
      untracked(() => this.load());
    });
    effect(() => {
      const campaignId = this.campaignId();
      if (campaignId !== null) untracked(() => this.fightList.setCampaign(campaignId));
    });
    effect(() => {
      this.fight();
      if (this.campaignId()) untracked(() => this.launcher.open(this.run()!, { replaceUrl: true }));
    });
  }

  canLeave(): boolean | Promise<boolean> {
    return this.switcher()?.canLeave() ?? true;
  }

  load(): void {
    const encounterId = this.id();
    this.loadFailed.set(encounterId === null);
    if (encounterId === null) return;

    if (this.fight() === null) this.findFight(encounterId);
  }

  onStart(encounter: EncounterResponse): void {
    if (this.starting()) return;
    this.starting.set(true);
    this.startFailed.set(false);

    this.starter.start(encounter.id, undefined, encounter.lastModifiedAt)
      .pipe(finalize(() => this.starting.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async run => {
          await this.openFight(run, { replaceUrl: true });
          afterNextRender(() => this.switcher()?.focusName(), { injector: this.injector });
        },
        error: () => this.startFailed.set(true),
      });
  }

  openFight(run: EncounterRunResponse, extras: { replaceUrl?: boolean } = {}): Promise<boolean> {
    return this.router.navigate([encounterRunPath(run.encounterId)], { queryParams: { fight: run.id }, ...extras });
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
          if (active) void this.openFight(active, { replaceUrl: true });
          else this.encounter.set(encounter);
        },
        error: () => this.loadFailed.set(true),
      });
  }
}
