import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output, viewChild } from '@angular/core';

import { focusAfterRender } from '../../../../../../utils/focus.utils';
import { ResourceTracker } from '../../../../../resource-tracker/resource-tracker';
import { SaveProblem } from '../../../../../save-problem/save-problem';
import { RosterEntry } from '../../../../roster';

/**
 * One adversary, or all Minions of a kind: the numbers a hit is compared with, and the marks to click. The
 * name, and the row around the marks, opens the stat block. A click on a mark never does.
 */
@Component({
  selector: 'app-run-roster-row',
  templateUrl: './run-roster-row.html',
  styleUrl: './run-roster-row.css',
  imports: [ResourceTracker, SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunRosterRow {
  private readonly injector = inject(Injector);
  private readonly name = viewChild.required<ElementRef<HTMLElement>>('name');

  readonly entry = input.required<RosterEntry>();
  readonly isOpen = input(false);
  readonly readonly = input(false);
  /** What could not be saved, such as "Stress" and "Note". */
  readonly notSaved = input<readonly string[]>([]);

  readonly opened = output<void>();
  /** For Minions, how many are defeated. */
  readonly hpMarked = output<number>();
  readonly stressMarked = output<number>();
  readonly retrySave = output<void>();

  readonly first = computed(() => this.entry().creatures[0]);
  /** Out of the fight, or has acted. */
  readonly state = computed(() => {
    const { isDefeated, isMinions } = this.entry();
    if (!isDefeated) return this.entry().acted;
    const { hitPointsMarked, hitPointMax } = this.first();
    return isMinions || hitPointsMarked >= hitPointMax ? 'Defeated' : 'Out of the fight';
  });
  /** There is room for one, so the first is the one that changes rolls most. */
  readonly conditions = computed(() => {
    const { conditions, isDefeated, numbers } = this.entry();
    const all = numbers?.isWeakened ? [...conditions, 'Weakened'] : conditions;
    if (isDefeated || all.length === 0) return null;
    return { short: all.length === 1 ? all[0] : `${all[0]} +${all.length - 1}`, all: all.join(', ') };
  });
  readonly problem = computed(() => {
    const labels = this.notSaved();
    return labels.length === 0 ? '' : `Not saved: ${labels.length === 1 ? labels[0] : `${labels.length} changes`}`;
  });

  onRetry(): void {
    this.retrySave.emit();
    focusAfterRender(() => this.name(), this.injector);
  }
}
