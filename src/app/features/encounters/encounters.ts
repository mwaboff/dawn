import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { EncounterService } from '../../shared/services/encounter.service';
import { EncounterRunService } from '../../shared/services/encounter-run.service';
import { EncounterResponse } from '../../shared/models/encounter-api.model';
import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { pointsText } from '../../shared/utils/encounter-points.utils';
import { tierRangeLabel } from '../../shared/utils/encounter-tier.utils';
import { fightName } from '../../shared/utils/fight-name.utils';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { InlineDeleteConfirm } from '../../shared/components/inline-delete-confirm/inline-delete-confirm';
import { SaveProblem } from '../../shared/components/save-problem/save-problem';
import { EncounterFight, encounterFight } from './encounter-fight';
import { EncounterFights } from './encounter-fights.service';
import { ENCOUNTER_NEW_PATH, encounterEditPath } from './encounter-routes';
import { FightLauncher } from './fight-launcher.service';
import { ListFightStarts } from './list-fight-starts.service';

/** One in-progress fight paired with the saved encounter it was started from, for display. */
export interface ActiveRunEntry {
  run: EncounterRunResponse;
  encounterName: string;
}

/**
 * The GM's saved encounters. `GET /api/dh/encounters` returns official, public, and the caller's
 * own encounters together (there's no server-side `mine` filter), so this narrows to `creatorId`
 * client-side -- official/public prebuilt encounters are a follow-up, not this phase's job.
 */
@Component({
  selector: 'app-encounters',
  templateUrl: './encounters.html',
  styleUrl: './encounters.css',
  imports: [RouterLink, ConfirmDialog, InlineDeleteConfirm, SaveProblem],
  providers: [EncounterFights, ListFightStarts],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Encounters implements OnInit {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly encounterService = inject(EncounterService);
  private readonly encounterRunService = inject(EncounterRunService);
  readonly starts = inject(ListFightStarts);
  private readonly fights = inject(EncounterFights);
  private readonly launcher = inject(FightLauncher);
  private readonly destroyRef = inject(DestroyRef);

  readonly newEncounterPath = ENCOUNTER_NEW_PATH;

  readonly encounters = signal<EncounterResponse[]>([]);
  readonly loading = signal(true);
  readonly error = signal(false);

  readonly pendingDeleteId = signal<number | null>(null);
  readonly confirmingDeleteId = signal<number | null>(null);
  readonly deletingId = signal<number | null>(null);
  readonly copyingId = signal<number | null>(null);
  /** The confirm dialog closes as soon as the request settles, so a failed delete needs its own
   * visible feedback -- otherwise it looks identical to a successful one. */
  readonly deleteError = signal(false);
  private deleteErrorTimeout?: ReturnType<typeof setTimeout>;

  readonly activeRuns = computed(() => this.fights.runs().filter(({ status }) => status === 'ACTIVE'));
  readonly activeRunEntries = computed<ActiveRunEntry[]>(() =>
    this.activeRuns().map(run => ({ run, encounterName: fightName(run) })),
  );

  readonly pendingDiscardId = signal<number | null>(null);
  readonly discardingId = signal<number | null>(null);
  readonly discardError = signal(false);
  private discardErrorTimeout?: ReturnType<typeof setTimeout>;

  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.deleteErrorTimeout);
      clearTimeout(this.discardErrorTimeout);
    });
  }

  ngOnInit(): void {
    this.load();
    this.fights.load();
  }

  /**
   * The empty-roster case is a presentational choice specific to this page (it manages the
   * adversary roster directly, so "you haven't added any yet" is more useful here than a tier
   * placeholder) -- not part of the shared tier-resolution rule, so it wraps rather than folds
   * into `tierRangeLabel`.
   */
  getTierRangeLabel(encounter: EncounterResponse): string {
    if (encounter.adversaries.length === 0) return 'No adversaries yet';
    return tierRangeLabel(encounter);
  }

  /** Without a number of players there is no budget to be over. */
  isOverBudget(encounter: EncounterResponse): boolean {
    return encounter.partySize != null && encounter.spentBattlePoints > encounter.suggestedBattlePoints;
  }

  fightOf({ id, campaignId }: EncounterResponse): EncounterFight {
    return encounterFight(id, campaignId, this.fights.runs());
  }

  pointsOf(encounter: EncounterResponse): string {
    return pointsText(encounter);
  }

  onCreate(): void {
    this.router.navigate([this.newEncounterPath]);
  }

  editPath(id: number): string {
    return encounterEditPath(id);
  }

  onOpen(run: EncounterRunResponse): void {
    this.launcher.open(run);
  }

  onCopy(id: number): void {
    this.copyingId.set(id);
    this.encounterService
      .copyEncounter(id)
      .pipe(catchError(() => { this.copyingId.set(null); return of(null); }))
      .subscribe(copy => {
        this.copyingId.set(null);
        if (copy) {
          this.router.navigate([encounterEditPath(copy.id)]);
        }
      });
  }

  onDeleteRequest(id: number): void {
    this.pendingDeleteId.set(id);
  }

  onDeleteConfirm(): void {
    this.confirmingDeleteId.set(this.pendingDeleteId());
  }

  onDeleteCancel(): void {
    this.pendingDeleteId.set(null);
  }

  onConfirmDelete(): void {
    const id = this.confirmingDeleteId();
    if (id === null) return;
    this.deletingId.set(id);
    // Not a catchError/of(null) pipe: a successful DELETE is 204 No Content, which HttpClient
    // also emits as `null` -- indistinguishable from a `null` failure sentinel. next/error are
    // the only channels that actually tell success and failure apart here.
    this.deleteError.set(false);
    this.encounterService.deleteEncounter(id).subscribe({
      next: () => {
        this.encounters.update(list => list.filter(e => e.id !== id));
        this.resetDeleteState();
      },
      error: () => {
        this.resetDeleteState();
        this.deleteError.set(true);
        clearTimeout(this.deleteErrorTimeout);
        this.deleteErrorTimeout = setTimeout(() => this.deleteError.set(false), 4000);
      },
    });
  }

  onCancelDelete(): void {
    this.resetDeleteState();
  }

  private resetDeleteState(): void {
    this.pendingDeleteId.set(null);
    this.confirmingDeleteId.set(null);
    this.deletingId.set(null);
  }

  onDiscardRequest(runId: number): void {
    this.pendingDiscardId.set(runId);
  }

  onDiscardCancel(): void {
    this.pendingDiscardId.set(null);
  }

  onDiscardConfirm(): void {
    const runId = this.pendingDiscardId();
    if (runId === null) return;
    this.discardingId.set(runId);
    this.discardError.set(false);
    // Same 204-as-null caveat as onConfirmDelete -- next/error are the only channels that tell a
    // successful discard from a failed one.
    this.encounterRunService.deleteRun(runId).subscribe({
      next: () => {
        this.fights.remove(runId);
        this.resetDiscardState();
      },
      error: () => {
        this.resetDiscardState();
        this.discardError.set(true);
        clearTimeout(this.discardErrorTimeout);
        this.discardErrorTimeout = setTimeout(() => this.discardError.set(false), 4000);
      },
    });
  }

  private resetDiscardState(): void {
    this.pendingDiscardId.set(null);
    this.discardingId.set(null);
  }

  private load(): void {
    const userId = this.authService.user()?.id;
    if (userId === undefined) {
      this.loading.set(false);
      return;
    }
    this.encounterService
      .getOwnEncounters(userId)
      .pipe(
        catchError(() => {
          this.error.set(true);
          return of([] as EncounterResponse[]);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(list => {
        this.encounters.set(list);
        this.loading.set(false);
      });
  }
}
