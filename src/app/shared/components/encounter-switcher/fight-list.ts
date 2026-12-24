import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, catchError, defer, map, switchMap } from 'rxjs';

import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterRunService } from '../../services/encounter-run.service';
import { onPageReturn } from '../../utils/page-return.utils';
import { Fights } from '../encounter-run/fights';

interface ListAnswer {
  readonly runs: readonly EncounterRunResponse[];
  /** On the clock of `performance.now()`. */
  readonly askedAt: number;
}

/**
 * The fights to switch between, in progress and finished: those of one campaign, whoever started them, or
 * else the GM's own. One request loads them all, and again when the GM comes back to the page. Provided by
 * the page that shows `EncounterSwitcher`.
 */
@Injectable()
export class FightList {
  private readonly runService = inject(EncounterRunService);
  private readonly fights = inject(Fights);

  protected readonly chosenCampaignId = signal<number | undefined>(undefined);
  /** Without one, these are the GM's own fights. */
  readonly campaignId = this.chosenCampaignId.asReadonly();
  readonly loading = signal(false);
  /** The fights known before stay when loading fails. */
  readonly loadFailed = signal(false);
  /** Loading failed because they are no longer a game master of the campaign. */
  readonly isForbidden = signal(false);
  private readonly answer = signal<ListAnswer | null>(null);
  readonly hasLoaded = computed(() => this.answer() !== null);

  /** Newest first. Each is shown as this list or the fight itself last heard, whichever is newer. */
  readonly all = computed(() => {
    const { runs, askedAt } = this.answer() ?? { runs: [], askedAt: 0 };
    return runs.map(run => this.fights.get(run.id).latest(run, askedAt));
  });
  readonly inProgress = computed(() => this.all().filter(({ status }) => status === 'ACTIVE'));
  /** Whether marks could not be saved in any of them, also one that is not on screen. */
  readonly hasFailedMarks = computed(() => this.all().some(({ id }) => this.fights.get(id).failedLabels().size > 0));

  private readonly reloads = new Subject<void>();

  constructor() {
    // Only the newest answer counts.
    this.reloads.pipe(switchMap(() => this.load()), takeUntilDestroyed()).subscribe(answer => {
      this.answer.set(answer);
      this.loading.set(false);
    });
    onPageReturn(() => {
      if (this.isInUse()) this.reload();
    });
  }

  reload(): void {
    this.reloads.next();
  }

  /** Doesn't load yet, unless this list is in use. */
  setCampaign(campaignId: number | undefined): void {
    if (campaignId === this.campaignId()) return;
    const isInUse = this.isInUse();
    this.chosenCampaignId.set(campaignId);
    this.answer.set(null);
    if (isInUse) this.reload();
  }

  /** Takes in a fight that was just started. */
  add(run: EncounterRunResponse): void {
    this.answer.update(answer => answer && { ...answer, runs: [run, ...answer.runs.filter(({ id }) => id !== run.id)] });
    // An answer on its way may not have it yet.
    if (this.loading()) this.reload();
  }

  /** Takes out a fight that was just deleted. */
  remove(runId: number): void {
    this.answer.update(answer => answer && { ...answer, runs: answer.runs.filter(({ id }) => id !== runId) });
    // An answer on its way may still have it.
    if (this.loading()) this.reload();
  }

  protected request(): Observable<EncounterRunResponse[]> {
    return this.runService.getRuns({ campaignId: this.campaignId() });
  }

  private isInUse(): boolean {
    return this.hasLoaded() || this.loading() || this.loadFailed();
  }

  private load(): Observable<ListAnswer> {
    return defer(() => {
      this.loading.set(true);
      this.loadFailed.set(false);
      this.isForbidden.set(false);
      const askedAt = performance.now();
      return this.request().pipe(map(runs => ({ runs, askedAt })));
    }).pipe(catchError((error: unknown) => {
      this.loading.set(false);
      this.loadFailed.set(true);
      this.isForbidden.set(error instanceof HttpErrorResponse && error.status === 403);
      return EMPTY;
    }));
  }
}
