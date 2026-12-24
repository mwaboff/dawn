import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';

import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { AuthService } from '../../../core/services/auth.service';
import { SignOut } from '../../../core/services/sign-out.service';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { CardSkeleton } from '../card-skeleton/card-skeleton';
import { CardError } from '../card-error/card-error';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { SaveProblem } from '../save-problem/save-problem';
import { RunAdversaryRow } from './components/run-adversary-row/run-adversary-row';
import { RunEnvironmentPanel } from './components/run-environment-panel/run-environment-panel';
import { RunLifecycleActions } from './components/run-lifecycle-actions/run-lifecycle-actions';
import { focusAfterRender } from '../../utils/focus.utils';
import { fightName } from '../../utils/fight-name.utils';
import { onPageReturn } from '../../utils/page-return.utils';
import { losingChangesText } from '../../services/unsaved-changes.service';
import { RESTART_CONSEQUENCES } from './fight-refusals';
import { adversaryName } from './fight-state';
import { Fights } from './fights';

/** Asked before something that loses what the GM entered. */
interface Question {
  readonly title: string;
  /** Read while it shows, because another change can still fail then. */
  readonly message: () => string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly answer: (yes: boolean) => void;
}

/**
 * The screen a GM actually fights an encounter on: live HP/Stress/Tokens per adversary, the
 * scene's environment stat block, and ending and reopening the run as a whole. What the host puts
 * inside the tag, such as the fight's name, comes first in the header. It shows from the start, also
 * while the fight loads and when that fails.
 *
 * {@link Fights} holds the fight: `FightState` loads it and saves every change. The environment stat
 * block and the controls for the run as a whole have a component each.
 *
 * Campaign-free by construction -- no `GmScreenContext`, no `ActivatedRoute` reads here.
 * `EncounterSwitcher` hosts it, for the GM screen and the `/encounters/:id/run` page. A fight that has ended stays on screen,
 * where it can be read and reopened, until the GM leaves it.
 */
@Component({
  selector: 'app-encounter-run-view',
  templateUrl: './encounter-run-view.html',
  styleUrl: './encounter-run-view.css',
  imports: [CardSkeleton, CardError, ConfirmDialog, SaveProblem, RunAdversaryRow, RunEnvironmentPanel, RunLifecycleActions],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EncounterRunView implements HoldsChanges {
  private readonly fights = inject(Fights);
  private readonly authService = inject(AuthService);
  private readonly signOut = inject(SignOut);
  private readonly injector = inject(Injector);
  private isDestroyed = false;

  /**
   * One view shows one fight. A host that can switch has to build it anew for each fight, with
   * `@for (id of [runId]; track id)`, so that no question or message carries over to the next one.
   */
  readonly runId = input.required<number>();
  readonly density = input<'comfortable' | 'compact'>('comfortable');
  /** The GM wants another fight of the same encounter instead of this one. */
  readonly otherFightOpened = output<EncounterRunResponse>();

  readonly fight = computed(() => this.fights.get(this.runId()));
  readonly run = computed(() => this.fight().run());
  /** The server takes no changes to a fight that has ended. */
  readonly isReadonly = computed(() => this.run()?.status === 'COMPLETED' || this.fight().underway() !== null);

  readonly question = signal<Question | null>(null);
  private readonly header = viewChild<ElementRef<HTMLElement>>('header');
  private readonly actions = viewChild(RunLifecycleActions);

  /** Polite live region text -- lets a screen-reader GM hear the result of a click. */
  readonly announcement = signal('');

  readonly adversaries = computed(() =>
    [...(this.run()?.adversaries ?? [])].sort((a, b) => a.displayOrder - b.displayOrder),
  );

  constructor() {
    effect(() => {
      const fight = this.fight();
      // Signing out leaves an empty fight for a moment, which nobody needs to load.
      if (!this.signOut.isSignedOut) untracked(() => fight.load());
    });
    onPageReturn(() => {
      if (this.run()) this.fight().load();
    });
    // Nobody is left to answer, so whatever was asked doesn't happen.
    inject(DestroyRef).onDestroy(() => {
      this.isDestroyed = true;
      this.question()?.answer(false);
      untracked(this.fight).hasEarlierMarks.set(false);
    });
  }

  canLeave(): boolean | Promise<boolean> {
    const answer = this.mayLeave();
    if (typeof answer === 'boolean') return answer;
    return answer.then(yes => {
      if (yes) this.fight().giveUpFailedChanges();
      return yes;
    });
  }

  /**
   * Asks the same as {@link canLeave}, but gives nothing up yet, for a host that may not get to leave.
   *
   * Changes that are only waiting are still saved after the GM has left. After signing out, failed
   * ones are kept for when the GM signs in again, and there is nothing here to stay for.
   */
  mayLeave(): boolean | Promise<boolean> {
    return !this.authService.user() || this.canLoseFailedChanges('Leave without saving?', 'Leave');
  }

  readonly mayEnd = () => {
    const answer = this.canLoseFailedChanges('End this fight without saving?', 'End fight');
    if (typeof answer === 'boolean') return answer;
    return answer.then(yes => {
      if (!yes && (this.isDestroyed || this.signOut.isUnderway())) this.fight().endCalledOff.set(true);
      return yes;
    });
  };

  onLoadAgain(): void {
    this.fight().load();
    focusAfterRender(() => this.header(), this.injector);
  }

  async onRestart(): Promise<void> {
    const yes = await this.ask({
      title: `Restart ${fightName(this.run() ?? {})}?`,
      message: () => RESTART_CONSEQUENCES,
      confirmLabel: 'Restart',
      cancelLabel: 'Cancel',
    });
    if (!yes) return;
    // The button goes with its message.
    this.header()?.nativeElement.focus();
    this.actions()?.restart();
  }

  onAnswered(yes: boolean): void {
    const question = this.question();
    this.question.set(null);
    question?.answer(yes);
  }

  onHpChange(rowId: number, value: number): void {
    const row = this.fight().change(rowId, ({ hitPointsMarked, hitPointMax, isDefeated }) => {
      const wasFull = hitPointsMarked >= hitPointMax;
      const isFull = value >= hitPointMax;
      // Below full, Defeated is the GM's own choice and stays.
      return { hitPointsMarked: value, isDefeated: isFull || (isDefeated && !wasFull) };
    });
    if (!row) return;

    const defeated = row.isDefeated ? ' Defeated.' : '';
    this.announcement.set(`${adversaryName(row)} marked ${value} of ${row.hitPointMax} HP.${defeated}`);
  }

  onStressChange(rowId: number, value: number): void {
    const row = this.fight().change(rowId, () => ({ stressMarked: value }));
    if (row) this.announcement.set(`${adversaryName(row)} marked ${value} of ${row.stressMax} Stress.`);
  }

  onTokensAdded(rowId: number, count: number): void {
    const row = this.fight().change(rowId, ({ tokens }) => ({ tokens: Math.max(0, tokens + count) }));
    if (row) this.announcement.set(`${adversaryName(row)} has ${row.tokens} token${row.tokens === 1 ? '' : 's'}.`);
  }

  onDefeatToggle(rowId: number): void {
    const row = this.fight().change(rowId, ({ isDefeated }) => ({ isDefeated: !isDefeated }));
    if (row) this.announcement.set(`${adversaryName(row)} ${row.isDefeated ? 'defeated' : 'revived'}.`);
  }

  private canLoseFailedChanges(title: string, confirmLabel: string): boolean | Promise<boolean> {
    if (!this.fight().hasFailedChanges()) return true;
    return this.ask({ title, message: () => losingChangesText(this.fight().failedText()), confirmLabel, cancelLabel: 'Stay' });
  }

  private ask(question: Omit<Question, 'answer'>): Promise<boolean> {
    this.question()?.answer(false);
    // Signing out has a question of its own.
    if (this.isDestroyed || this.signOut.isUnderway()) return Promise.resolve(false);
    return new Promise(answer => this.question.set({ ...question, answer }));
  }
}
