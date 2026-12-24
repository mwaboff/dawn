import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, catchError, defer, finalize, switchMap, tap, timeout } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterResponse } from '../../models/encounter-api.model';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterRunService } from '../../services/encounter-run.service';
import { EncounterService } from '../../services/encounter.service';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { ReopenRefused, failedRestartText, isRefused } from '../encounter-run/fight-refusals';
import { UNCONFIRMED_TEXT } from '../encounter-run/fight-state';
import { Fights } from '../encounter-run/fights';
import { EncounterChoice } from './encounter-choice';
import { FightList } from './fight-list';

/** The GM's encounters beside the {@link FightList}, and what the switcher does with a row. */
@Injectable()
export class EncounterChoices {
  readonly fightList = inject(FightList);
  private readonly fights = inject(Fights);
  private readonly runService = inject(EncounterRunService);
  private readonly encounterService = inject(EncounterService);
  private readonly authService = inject(AuthService);

  /** The GM's own encounters. Null until they are known. */
  readonly encounters = signal<readonly EncounterResponse[] | null>(null);
  private readonly encountersFailed = signal(false);
  readonly loading = computed(() => !this.loadFailed() && (this.encounters() === null || !this.fightList.hasLoaded()));
  readonly loadFailed = computed(() => this.encountersFailed() || this.fightList.loadFailed());

  /** The encounter of the row that is waiting for an answer. Until then no other row can be used. */
  readonly busyId = signal<number | null>(null);
  /** What went wrong with the last action. It is read while it shows, because the lists are loaded again after it. */
  readonly problem = signal<(() => string) | null>(null);

  private readonly reloads = new Subject<void>();

  constructor() {
    this.reloads.pipe(switchMap(() => this.loadEncounters()), takeUntilDestroyed()).subscribe(encounters => this.encounters.set(encounters));
  }

  /** Two requests, however many encounters and fights there are. What was known stays on screen meanwhile. */
  reload(): void {
    this.fightList.reload();
    this.reloadEncounters();
  }

  reloadEncounters(): void {
    this.reloads.next();
  }

  /** The server gives back the fight in progress if there is one already, so trying again is safe. */
  start({ encounterId, name }: EncounterChoice): Observable<EncounterRunResponse> {
    const campaignId = this.fightList.campaignId();
    const started$ = this.runService.startRun(encounterId, { campaignId }).pipe(
      timeout(ANSWER_TIMEOUT_MS),
      tap(run => {
        this.fightList.add(run);
        this.fights.get(run.id).checkForEarlierMarks(run);
      }),
    );
    return this.act(encounterId, started$, error => {
      if (isRefused(error)) return `${name} can't be started, because the campaign has ended.`;
      // It may have started all the same, and then the list has it.
      const isInProgress = this.fightList.inProgress().some(run => run.encounterId === encounterId);
      return isInProgress ? '' : `Couldn't start ${name}.`;
    });
  }

  reopen({ encounterId, name }: EncounterChoice, run: EncounterRunResponse): Observable<EncounterRunResponse> {
    const fight = this.fights.get(run.id);
    return this.act(encounterId, defer(() => fight.reopen()), error => {
      if (fight.unconfirmed()) return `${name}: ${UNCONFIRMED_TEXT.reopening}`;
      return error instanceof ReopenRefused ? error.message : `Couldn't reopen ${name}.`;
    });
  }

  restart({ encounterId, name }: EncounterChoice, run: EncounterRunResponse): Observable<EncounterRunResponse> {
    const fight = this.fights.get(run.id);
    return this.act(encounterId, defer(() => fight.restart(run)), error => {
      if (fight.unconfirmed()) return `${name}: ${UNCONFIRMED_TEXT.restarting}`;
      if (fight.run()?.status === 'COMPLETED') return `${name} was ended somewhere else, so it was not restarted.`;
      return failedRestartText(name, error);
    });
  }

  /** Completes without a fight when it fails. The lists are loaded again then, to show how things really are. */
  private act(
    encounterId: number,
    action$: Observable<EncounterRunResponse>,
    explain: (error: unknown) => string,
  ): Observable<EncounterRunResponse> {
    return defer(() => {
      this.busyId.set(encounterId);
      this.problem.set(null);
      return action$;
    }).pipe(
      catchError((error: unknown) => {
        this.problem.set(() => explain(error));
        this.reload();
        return EMPTY;
      }),
      finalize(() => this.busyId.set(null)),
    );
  }

  private loadEncounters(): Observable<EncounterResponse[]> {
    const userId = this.authService.user()?.id;
    if (userId === undefined) return EMPTY;
    this.encountersFailed.set(false);
    return this.encounterService.getOwnEncounters(userId).pipe(catchError(() => {
      this.encountersFailed.set(true);
      return EMPTY;
    }));
  }
}
