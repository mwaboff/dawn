import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, tap } from 'rxjs';

import { EncounterRunService } from '../../../../services/encounter-run.service';
import { EncounterRunResponse } from '../../../../models/encounter-run-api.model';
import { focusAfterRender } from '../../../../utils/focus.utils';
import { SaveProblem } from '../../../save-problem/save-problem';
import { FightState } from '../../fight-state';

function isRefused(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 400;
}

/**
 * End, reopen or restart the fight, and open its encounter for editing in a new tab. An edit never
 * touches the fight, which keeps its own copy of the adversaries until it is restarted.
 *
 * The questions come from the host. This sits in a sticky header, and a dialog drawn there would be
 * covered by the page's own bars.
 */
@Component({
  selector: 'app-run-lifecycle-actions',
  templateUrl: './run-lifecycle-actions.html',
  styleUrl: './run-lifecycle-actions.css',
  imports: [RouterLink, SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // On the host, because focus stays on the Edit link while its note is open.
  host: { '(keydown.escape)': 'showEditNote.set(false)' },
})
export class RunLifecycleActions {
  private readonly runService = inject(EncounterRunService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly fight = input.required<FightState>();
  /** Asks the GM if something could not be saved. */
  readonly mayEnd = input.required<() => boolean | Promise<boolean>>();
  /** Always asks the GM. */
  readonly mayRestart = input.required<() => Promise<boolean>>();
  readonly encounterLabel = input.required<string>();
  /** Without it there is no Edit link. */
  readonly editHref = input<string>();

  /** The GM wants the other fight of this encounter, the one that keeps this one from being reopened. */
  readonly otherFightOpened = output<EncounterRunResponse>();

  readonly unconfirmedText = {
    ending: "Couldn't reach the server, so it isn't known whether the fight ended.",
    reopening: "Couldn't reach the server, so it isn't known whether the fight was reopened.",
    restarting: "Couldn't reach the server, so it isn't known whether the fight was restarted.",
  };
  readonly hasEnded = computed(() => this.fight().run()?.status === 'COMPLETED');
  readonly error = signal<string | null>(null);
  readonly otherFight = signal<EncounterRunResponse | null>(null);
  /** Polite live region text. */
  readonly announcement = signal('');
  readonly showEditNote = signal(false);

  private readonly controls = viewChild<ElementRef<HTMLElement>>('controls');

  onEnd(): void {
    this.follow(this.fight().end(this.mayEnd()), 'Fight ended.', error => this.error.set(isRefused(error)
      ? "This fight can't be ended, because its campaign has ended."
      : "Couldn't end the fight."));
  }

  onReopen(): void {
    this.follow(this.fight().reopen(), 'Fight reopened.', error => this.explainRefusedReopen(error));
  }

  async onRestart(): Promise<void> {
    if (!(await this.mayRestart()())) return;
    this.follow(this.fight().restart(), 'Fight restarted.', error => this.error.set(isRefused(error)
      ? "This fight can't be restarted. Its encounter was deleted, or its campaign has ended."
      : "Couldn't restart the fight."));
  }

  private follow(change$: Observable<EncounterRunResponse>, done: string, onError: (error: unknown) => void): void {
    this.error.set(null);
    this.otherFight.set(null);
    this.announcement.set('');
    const status = this.fight().run()?.status;

    change$.pipe(
      tap({ complete: () => this.keepFocus(), error: () => this.keepFocus() }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => this.announcement.set(done),
      error: (error: unknown) => {
        // If it was ended or deleted meanwhile, or nobody knows, the fight says so itself.
        if (this.fight().run()?.status === status && !this.fight().unconfirmed()) onError(error);
      },
    });
  }

  /** The server doesn't say why in a form the app can read, so this looks for the usual reason. */
  private explainRefusedReopen(error: unknown): void {
    const run = this.fight().run();
    if (!run || !isRefused(error)) {
      this.error.set("Couldn't reopen the fight.");
      return;
    }

    this.runService.getRuns({ status: 'ACTIVE', campaignId: run.campaignId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: runs => {
          const other = runs.find(({ encounterId, campaignId }) => encounterId === run.encounterId && campaignId === run.campaignId);
          if (other) this.otherFight.set(other);
          else this.error.set("This fight can't be reopened. Its encounter was deleted, or its campaign has ended.");
        },
        error: () => this.error.set("Couldn't reopen the fight."),
      });
  }

  /** The pressed button is gone or was disabled. Leaves the focus alone if the GM moved on meanwhile. */
  private keepFocus(): void {
    const active = document.activeElement;
    if (active && active !== document.body && !this.host.nativeElement.contains(active)) return;
    focusAfterRender(() => this.controls(), this.injector);
  }
}
