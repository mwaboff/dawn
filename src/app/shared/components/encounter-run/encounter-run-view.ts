import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';

import { EncounterRunAdversaryResponse } from '../../models/encounter-run-api.model';
import { CardSkeleton } from '../card-skeleton/card-skeleton';
import { CardError } from '../card-error/card-error';
import { SaveProblem } from '../save-problem/save-problem';
import { RunAdversaryRow } from './components/run-adversary-row/run-adversary-row';
import { RunEnvironmentPanel } from './components/run-environment-panel/run-environment-panel';
import { RunLifecycleActions } from './components/run-lifecycle-actions/run-lifecycle-actions';
import { FightState } from './fight-state';

/**
 * The screen a GM actually fights an encounter on: live HP/Stress/Tokens per adversary, the
 * scene's environment stat block, and Complete/Reset/Delete Encounter for the run as a whole.
 *
 * {@link FightState} loads the fight and saves every change to it. The environment stat block and
 * ending the run have a component each.
 *
 * Campaign-free by construction -- no `GmScreenContext`, no `ActivatedRoute` reads here. The campaign
 * GM screen and the `/encounters/:id/run` page both host it, and the host decides what happens after
 * the run ends -- this component only emits `completed`/`encounterDeleted`.
 */
@Component({
  selector: 'app-encounter-run-view',
  templateUrl: './encounter-run-view.html',
  styleUrl: './encounter-run-view.css',
  imports: [CardSkeleton, CardError, SaveProblem, RunAdversaryRow, RunEnvironmentPanel, RunLifecycleActions],
  providers: [FightState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class EncounterRunView {
  readonly fight = inject(FightState);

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

  readonly run = this.fight.run;
  /** The server takes no changes to a fight that has ended. */
  readonly hasEnded = computed(() => this.run()?.status === 'COMPLETED');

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
      const id = this.runId();
      untracked(() => this.fight.open(id));
    });
  }

  /** Closing the tab would drop what is still waiting, so the browser asks first. */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.fight.hasUnsavedChanges()) event.preventDefault();
  }

  onHpChange(rowId: number, value: number): void {
    const row = this.fight.change(rowId, 'hp', ({ hitPointsMarked, hitPointMax, isDefeated }) => ({
      hitPointsMarked: value,
      // The last circle defeats an adversary, and taking that mark off brings it back. Below that,
      // Defeated is the GM's own choice and stays.
      isDefeated: value >= hitPointMax || (isDefeated && hitPointsMarked < hitPointMax),
    }));
    if (!row) return;

    const defeated = row.isDefeated ? ' Defeated.' : '';
    this.announcement.set(`${this.rowLabel(row)} marked ${value} of ${row.hitPointMax} HP.${defeated}`);
  }

  onStressChange(rowId: number, value: number): void {
    const row = this.fight.change(rowId, 'stress', () => ({ stressMarked: value }));
    if (row) this.announcement.set(`${this.rowLabel(row)} marked ${value} of ${row.stressMax} Stress.`);
  }

  onTokensAdded(rowId: number, count: number): void {
    const row = this.fight.change(rowId, 'tokens', ({ tokens }) => ({ tokens: Math.max(0, tokens + count) }));
    if (row) this.announcement.set(`${this.rowLabel(row)} has ${row.tokens} token${row.tokens === 1 ? '' : 's'}.`);
  }

  onDefeatToggle(rowId: number): void {
    const row = this.fight.change(rowId, 'hp', ({ isDefeated }) => ({ isDefeated: !isDefeated }));
    if (row) this.announcement.set(`${this.rowLabel(row)} ${row.isDefeated ? 'defeated' : 'revived'}.`);
  }

  onNoteChange(rowId: number, note: string): void {
    this.fight.change(rowId, 'note', () => ({ note }));
  }

  rowLabel(row: EncounterRunAdversaryResponse): string {
    return row.label ?? row.adversary?.name ?? 'Adversary';
  }
}
