import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';

import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { AuthService } from '../../../core/services/auth.service';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { CardSkeleton } from '../card-skeleton/card-skeleton';
import { CardError } from '../card-error/card-error';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { SaveProblem } from '../save-problem/save-problem';
import { RunAdversaryRow } from './components/run-adversary-row/run-adversary-row';
import { RunEnvironmentPanel } from './components/run-environment-panel/run-environment-panel';
import { RunLifecycleActions } from './components/run-lifecycle-actions/run-lifecycle-actions';
import { fightName } from '../../utils/fight-name.utils';
import { onPageReturn } from '../../utils/page-return.utils';
import { losingChangesText } from '../../services/unsaved-changes.service';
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
 * scene's environment stat block, and ending, reopening and restarting the run as a whole.
 *
 * {@link Fights} holds the fight: `FightState` loads it and saves every change. The environment stat
 * block and the controls for the run as a whole have a component each.
 *
 * Campaign-free by construction -- no `GmScreenContext`, no `ActivatedRoute` reads here. The campaign
 * GM screen and the `/encounters/:id/run` page both host it. A fight that has ended stays on screen,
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
  private isDestroyed = false;

  /**
   * One view shows one fight. A host that can switch has to build it anew for each fight, with
   * `@for (id of [runId]; track id)`, so that no question or message carries over to the next one.
   */
  readonly runId = input.required<number>();
  readonly density = input<'comfortable' | 'compact'>('comfortable');
  /** Gates the title and standing count only -- `RunLifecycleActions` always renders, since it's the
   * only way to end a run and no host may lose it. */
  readonly showHeader = input<boolean>(true);
  /** The encounter editor's URL, opened in a new tab from `RunLifecycleActions`'s Edit control.
   * Optional and passed straight through with no fallback: this component can't import
   * `encounterEditPath()` itself (`shared/` must never import from `features/`), so a host that
   * doesn't supply one simply doesn't get an Edit control, rather than this component inventing a
   * hand-typed URL that could drift from the real route. */
  readonly editHref = input<string>();
  /** The GM wants another fight of the same encounter instead of this one. */
  readonly otherFightOpened = output<EncounterRunResponse>();

  readonly fight = computed(() => this.fights.get(this.runId()));
  readonly run = computed(() => this.fight().run());
  readonly title = computed(() => {
    const run = this.run();
    return run ? fightName(run) : '';
  });
  /** The server takes no changes to a fight that has ended. */
  readonly isReadonly = computed(() => this.run()?.status === 'COMPLETED' || this.fight().underway() !== null);

  readonly question = signal<Question | null>(null);

  /** Polite live region text -- lets a screen-reader GM hear the result of a click. */
  readonly announcement = signal('');

  readonly adversaries = computed(() =>
    [...(this.run()?.adversaries ?? [])].sort((a, b) => a.displayOrder - b.displayOrder),
  );

  /** "4 of 7 standing" -- the single number a GM checks most often mid-fight. Absent when the
   * encounter has no adversaries at all; there's no fight left to summarize. */
  readonly standingCount = computed(() => {
    const rows = this.adversaries();
    if (rows.length === 0) return null;
    const standing = rows.filter(row => !row.isDefeated).length;
    return `${standing} of ${rows.length} standing`;
  });

  constructor() {
    effect(() => {
      const fight = this.fight();
      untracked(() => fight.load());
    });
    onPageReturn(() => {
      if (this.run()) this.fight().load();
    });
    // Nobody is left to answer, so whatever was asked doesn't happen.
    inject(DestroyRef).onDestroy(() => {
      this.isDestroyed = true;
      this.question()?.answer(false);
    });
  }

  /**
   * Changes that are only waiting are still saved after the GM has left. After signing out, failed
   * ones are kept for when the GM signs in again, and there is nothing here to stay for.
   */
  canLeave(): boolean | Promise<boolean> {
    if (!this.authService.user()) return true;
    const answer = this.canLoseFailedChanges('Leave without saving?', 'Leave');
    if (typeof answer === 'boolean') return answer;
    return answer.then(yes => {
      if (yes) this.fight().giveUpFailedChanges();
      return yes;
    });
  }

  readonly mayEnd = () => this.canLoseFailedChanges('End this fight without saving?', 'End fight');

  readonly mayRestart = () => this.ask({
    title: `Restart ${this.title()}?`,
    message: () => 'This clears all HP, Stress, tokens and notes, and brings back everyone who was defeated. '
      + 'Adversaries added during the fight are taken out. Changes saved to the encounter since then come in. '
      + "You can't undo this.",
    confirmLabel: 'Restart',
    cancelLabel: 'Cancel',
  });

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
    if (this.isDestroyed) return Promise.resolve(false);
    return new Promise(answer => this.question.set({ ...question, answer }));
  }
}
