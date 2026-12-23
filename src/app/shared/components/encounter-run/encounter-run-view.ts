import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';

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
import { onPageReturn } from '../../utils/page-return.utils';
import { adversaryName, losingChangesText } from './fight-state';
import { Fights } from './fights';

/** Asked before the GM does something that would lose changes. */
interface LosingChangesQuestion {
  readonly title: string;
  readonly confirmLabel: string;
  readonly answer: (yes: boolean) => void;
}

/**
 * The screen a GM actually fights an encounter on: live HP/Stress/Tokens per adversary, the
 * scene's environment stat block, and Complete/Reset/Delete Encounter for the run as a whole.
 *
 * {@link Fights} holds the fight: `FightState` loads it and saves every change. The environment stat
 * block and ending the run have a component each.
 *
 * Campaign-free by construction -- no `GmScreenContext`, no `ActivatedRoute` reads here. The campaign
 * GM screen and the `/encounters/:id/run` page both host it, and the host decides what happens after
 * the run ends -- this component only emits `completed`/`encounterDeleted`.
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

  readonly runId = input.required<number>();
  readonly density = input<'comfortable' | 'compact'>('comfortable');
  /** Gates the title and standing count only -- `RunLifecycleActions` (Complete/Discard) always
   * renders, since it's the only way to end a run and no host may lose it. */
  readonly showHeader = input<boolean>(true);
  /** Heading text for `showHeader`'s `<h2>`. The GM panel host supplies its own chrome (and
   * hides this title/standing block), so only the standalone run page -- the one place that
   * knows which encounter this is -- has a reason to override the generic default. */
  readonly title = input<string>('Running Encounter');
  /** The encounter editor's URL, opened in a new tab from `RunLifecycleActions`'s Edit control.
   * Optional and passed straight through with no fallback: this component can't import
   * `encounterEditPath()` itself (`shared/` must never import from `features/`), so a host that
   * doesn't supply one simply doesn't get an Edit control, rather than this component inventing a
   * hand-typed URL that could drift from the real route. */
  readonly editHref = input<string>();
  readonly completed = output<void>();
  /** The encounter itself was deleted (not just this run) -- distinct from `completed` since a
   * host may reasonably want to react differently (e.g. a toast confirming what's actually gone). */
  readonly encounterDeleted = output<void>();

  /** Reset starts a new run, so this can differ from the input. */
  private readonly shownRunId = linkedSignal(() => this.runId());
  readonly fight = computed(() => this.fights.get(this.shownRunId()));
  readonly run = computed(() => this.fight().run());
  /** The server takes no changes to a fight that has ended. */
  readonly hasEnded = computed(() => this.run()?.status === 'COMPLETED');

  readonly question = signal<LosingChangesQuestion | null>(null);
  readonly losingChangesText = computed(() => losingChangesText(this.fight().failedNames()));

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
      this.runId();
      untracked(() => this.fight().load());
    });
    onPageReturn(() => {
      if (this.run()) this.fight().load();
    });
  }

  /**
   * Changes that are only waiting are still saved after the GM has left. After signing out, failed
   * ones are kept for when the GM signs in again, and there is nothing here to stay for.
   */
  canLeave(): boolean | Promise<boolean> {
    if (!this.authService.user()) return true;
    return this.canLoseFailedChanges('Leave without saving?', 'Leave');
  }

  readonly canEnd = () => this.canLoseFailedChanges('End this fight without saving?', 'End fight');

  onAnswered(yes: boolean): void {
    const question = this.question();
    this.question.set(null);
    if (yes) this.fight().giveUpFailedChanges();
    question?.answer(yes);
  }

  onReset(newRun: EncounterRunResponse): void {
    this.fights.forget(this.shownRunId());
    this.fights.add(newRun);
    this.shownRunId.set(newRun.id);
    this.announcement.set('Encounter reset to its starting state.');
  }

  onEncounterDeleted(): void {
    this.fights.forget(this.shownRunId());
    this.encounterDeleted.emit();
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
    this.question()?.answer(false);
    return new Promise(answer => this.question.set({ title, confirmLabel, answer }));
  }
}
