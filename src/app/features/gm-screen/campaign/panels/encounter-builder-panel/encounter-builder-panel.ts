import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, forkJoin, tap } from 'rxjs';

import { AuthService } from '../../../../../core/services/auth.service';
import { fightName } from '../../../../../shared/utils/fight-name.utils';
import { EncounterResponse } from '../../../../../shared/models/encounter-api.model';
import { EncounterRunResponse } from '../../../../../shared/models/encounter-run-api.model';
import { EncounterService } from '../../../../../shared/services/encounter.service';
import { EncounterRunService } from '../../../../../shared/services/encounter-run.service';
import { EncounterRunView } from '../../../../../shared/components/encounter-run/encounter-run-view';
import { CardError } from '../../../../../shared/components/card-error/card-error';
import { CampaignFights } from '../../campaign-fights.service';
import { GmScreenContext } from '../../gm-screen-context.service';
import { PanelEncounterRow } from './components/panel-encounter-row/panel-encounter-row';
import { LastFight } from './last-fight.service';
import { ENCOUNTER_NEW_PATH, encounterEditPath } from '../../../../encounters/encounter-routes';

/** The page-0 request size below -- kept alongside the note that warns the GM the list may be
 * truncated at it. */
const FETCH_SIZE = 100;

/**
 * Hosts the campaign's visible encounters (official, public, or the GM's own) and lets a GM run
 * one. Thin host only -- fight logic lives entirely in `EncounterRunView` (Phase 5); this panel
 * lists encounters, starts/resumes a run, and swaps between the list and the run view.
 *
 * There is no "attach" step. An earlier version tracked one locally "attached" encounter in
 * `localStorage`, but that made a second GM blind to a run already in progress: their browser had
 * no record of it, so the encounter looked untouched. A run's own `campaignId` (set when it
 * starts, via `startRun`) is what's genuinely campaign-shared, so `resumingId()` reads the
 * server's ACTIVE-run list directly -- every row that already has a run shows "Resume" for every
 * GM, with no per-browser state to go stale or disagree between them.
 *
 * When the GM screen opens, it goes straight to the fight last open on this device, or else to the
 * newest one in progress.
 *
 * `EncounterRunView` is hosted at `density="compact"` with `[showHeader]="false"`, which hides
 * only its title/standing block. This panel's own compact header supplies just the run name plus a
 * "Back to list" escape that returns to the list without ending the run (it stays resumable for any
 * GM in the campaign).
 */
@Component({
  selector: 'app-encounter-builder-panel',
  templateUrl: './encounter-builder-panel.html',
  styleUrl: './encounter-builder-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncounterRunView, CardError, PanelEncounterRow, RouterLink],
})
export class EncounterBuilderPanel {
  private readonly context = inject(GmScreenContext);
  private readonly encounterService = inject(EncounterService);
  private readonly runService = inject(EncounterRunService);
  private readonly campaignFights = inject(CampaignFights);
  private readonly authService = inject(AuthService);
  private readonly lastFight = inject(LastFight);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly newEncounterPath = ENCOUNTER_NEW_PATH;
  readonly fightName = fightName;

  private readonly encounterList = signal<readonly EncounterResponse[]>([]);
  readonly encounters = this.encounterList.asReadonly();

  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly startingEncounterId = signal<number | null>(null);
  readonly startError = signal<string | null>(null);
  /** The fight on screen. */
  readonly activeRun = signal<EncounterRunResponse | null>(null);
  private hasRestoredFight = false;

  /** Only the GM who made an encounter can edit it. */
  readonly editHref = computed(() => {
    const encounter = this.encounterList().find(({ id }) => id === this.activeRun()?.encounterId);
    return encounter && encounter.creatorId === this.authService.user()?.id ? encounterEditPath(encounter.id) : undefined;
  });

  /** True while `refreshActiveRuns()` is in flight, so a Resume click can't act on the
   * about-to-be-replaced list of fights before the fresh data lands -- see `onRun()`. */
  readonly refreshingRuns = signal(false);

  readonly query = signal('');
  /** Narrows what's already loaded -- see `atFetchCap` for the honest caveat about what "already
   * loaded" means once the fetch is at its page size. */
  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.encounterList();
    return q ? all.filter(e => e.name.toLowerCase().includes(q)) : all;
  });
  readonly atFetchCap = computed(() => this.encounterList().length >= FETCH_SIZE);

  private readonly runView = viewChild(EncounterRunView);
  private readonly runHeadingRef = viewChild<ElementRef<HTMLElement>>('runHeading');
  private readonly listHeadingRef = viewChild<ElementRef<HTMLElement>>('listHeading');

  constructor() {
    effect(() => {
      const campaignId = this.context.campaignId();
      untracked(() => this.load(campaignId));
    });
    effect(() => {
      const run = this.runView()?.run();
      if (run) untracked(() => this.campaignFights.update(run));
    });
    effect(() => this.campaignFights.hasFailedMarks.set(!!this.runView()?.fight().failedText()));
  }

  /** Whether `encounterId` already has an ACTIVE run tagged to this campaign. */
  resumingId(encounterId: number): boolean {
    return this.findActiveRun(encounterId) !== undefined;
  }

  onQueryInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  onRun(encounter: EncounterResponse): void {
    const campaignId = this.context.campaignId();
    if (campaignId === null || this.startingEncounterId() !== null || this.refreshingRuns()) return;

    const existing = this.findActiveRun(encounter.id);
    if (existing) {
      this.openFight(existing);
      return;
    }

    this.startingEncounterId.set(encounter.id);
    this.startError.set(null);

    this.runService
      .startRun(encounter.id, { campaignId })
      .pipe(
        tap(run => {
          this.startingEncounterId.set(null);
          this.campaignFights.update(run);
          this.openFight(run);
        }),
        catchError(() => {
          this.startingEncounterId.set(null);
          this.startError.set(`Couldn't start "${encounter.name}" — try again.`);
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  openFight(run: EncounterRunResponse): void {
    this.showFight(run);
    this.focusAfterRender(() => this.runHeadingRef()?.nativeElement.focus());
  }

  /**
   * Back is non-destructive -- the run keeps going. It may have been ended while it was on screen,
   * here or by another GM, so the list of runs in progress is loaded again.
   */
  async onBackToList(): Promise<void> {
    const canLeave = this.runView()?.canLeave() ?? true;
    if (canLeave !== true && !(await canLeave)) return;

    this.activeRun.set(null);
    this.refreshActiveRuns();
    this.focusAfterRender(() => this.listHeadingRef()?.nativeElement.focus());
  }

  retryLoad(): void {
    this.load(this.context.campaignId());
  }

  private showFight(run: EncounterRunResponse): void {
    const campaignId = this.context.campaignId();
    if (campaignId !== null) this.lastFight.remember(campaignId, run.id);
    this.activeRun.set(run);
  }

  /** Runs come newest first. One that was ended or deleted meanwhile is not among them. */
  private restoreFight(campaignId: number, runs: readonly EncounterRunResponse[]): void {
    if (this.hasRestoredFight) return;
    this.hasRestoredFight = true;

    const lastId = this.lastFight.read(campaignId);
    const run = runs.find(({ id }) => id === lastId) ?? runs[0];
    if (run) this.showFight(run);
  }

  /** Schedules DOM work (focus) for after Angular has rendered the resulting state change --
   * the framework's actual contract for this, rather than a `queueMicrotask` racing zoneless CD. */
  private focusAfterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }

  private findActiveRun(encounterId: number): EncounterRunResponse | undefined {
    return this.campaignFights.inProgress().find(run => run.encounterId === encounterId);
  }

  /**
   * `refreshingRuns` closes the window between "Back was clicked" and "the fresh list landed" --
   * `onRun()` refuses to act on the list of fights while it's set, so a Resume click can't open a run
   * that has ended just because this GET hadn't resolved yet.
   *
   * A failed refresh must not leave that list stale forever (a GM would be stuck retrying a
   * dead run indefinitely with no recovery path), so failure falls back to the same full `load()`
   * that `retryLoad()` already uses -- its existing loading/error UI is the recovery
   * path here too, rather than a second bespoke error surface for this one call site. `load()`
   * flips `loading` to `true` in the same synchronous tick this clears `refreshingRuns`, so the
   * list is never rendered clickable in between with data that's still stale.
   */
  private refreshActiveRuns(): void {
    const campaignId = this.context.campaignId();
    if (campaignId === null) return;

    this.refreshingRuns.set(true);

    this.campaignFights
      .load()
      .pipe(
        tap(() => this.refreshingRuns.set(false)),
        catchError(() => {
          this.refreshingRuns.set(false);
          this.load(campaignId);
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private load(campaignId: number | null): void {
    if (campaignId === null) return;

    this.loading.set(true);
    this.loadFailed.set(false);

    forkJoin({
      encounters: this.encounterService.getEncounters({ size: FETCH_SIZE }),
      runs: this.campaignFights.load(),
    })
      .pipe(
        tap(({ encounters, runs }) => {
          this.encounterList.set(encounters.content);
          this.loading.set(false);
          this.restoreFight(campaignId, runs);
        }),
        catchError(() => {
          this.loadFailed.set(true);
          this.loading.set(false);
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }
}
