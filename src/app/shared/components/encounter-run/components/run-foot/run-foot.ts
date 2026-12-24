import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, tap } from 'rxjs';

import { EncounterRunResponse } from '../../../../models/encounter-run-api.model';
import { focusAfterRender } from '../../../../utils/focus.utils';
import { SaveProblem } from '../../../save-problem/save-problem';
import { fightName } from '../../../../utils/fight-name.utils';
import { ReopenRefused, failedRestartText, isRefused } from '../../fight-refusals';
import { FightState, UNCONFIRMED_TEXT } from '../../fight-state';

/** Below the roster: ends or reopens the fight, and restarts it for a host that asks for that. The questions come from the host. */
@Component({
  selector: 'app-run-foot',
  templateUrl: './run-foot.html',
  styleUrl: './run-foot.css',
  imports: [SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunFoot {
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly fight = input.required<FightState>();
  /** Asks the GM if something could not be saved. */
  readonly mayEnd = input.required<() => boolean | Promise<boolean>>();

  /** Whether the window that "Add adversary" opens is there. */
  readonly isAdding = input(false);

  /** With the button that was pressed. */
  readonly addPressed = output<HTMLElement>();
  /** The GM wants the other fight of this encounter, the one that keeps this one from being reopened. */
  readonly otherFightOpened = output<EncounterRunResponse>();

  readonly unconfirmedText = UNCONFIRMED_TEXT;
  readonly hasEnded = computed(() => this.fight().run()?.status === 'COMPLETED');
  readonly error = signal<string | null>(null);
  /** Goes with the error, when that other fight is the reason. */
  readonly otherFight = signal<EncounterRunResponse | null>(null);
  /** Polite live region text. */
  readonly announcement = signal('');

  private readonly action = viewChild<ElementRef<HTMLElement>>('action');
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('add');

  constructor() {
    let wasUnconfirmed = false;
    effect(() => {
      const isUnconfirmed = this.fight().unconfirmed() !== null;
      if (wasUnconfirmed && !isUnconfirmed) untracked(() => this.keepFocus());
      wasUnconfirmed = isUnconfirmed;
    });
  }

  onEnd(): void {
    this.follow(this.fight().end(this.mayEnd()), 'Fight ended.', error => this.error.set(isRefused(error)
      ? "This fight can't be ended, because its campaign has ended."
      : "Couldn't end the fight."));
  }

  onReopen(): void {
    this.follow(this.fight().reopen(), 'Fight reopened.', error => {
      const isExplained = error instanceof ReopenRefused;
      this.error.set(isExplained ? error.message : "Couldn't reopen the fight.");
      this.otherFight.set(isExplained ? error.otherFight ?? null : null);
    });
  }

  focusAdd(): void {
    this.addButton()?.nativeElement.focus();
  }

  /** The host has asked the GM. */
  restart(): void {
    const name = fightName(this.fight().run() ?? {});
    this.follow(this.fight().restart(), 'Fight restarted.', error => this.error.set(failedRestartText(name, error)));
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

  /** The pressed button is gone or was disabled. Leaves the focus alone if the GM moved on meanwhile. */
  private keepFocus(): void {
    const active = document.activeElement;
    if (active && active !== document.body && !this.host.nativeElement.contains(active)) return;
    focusAfterRender(() => this.action(), this.injector);
  }
}
