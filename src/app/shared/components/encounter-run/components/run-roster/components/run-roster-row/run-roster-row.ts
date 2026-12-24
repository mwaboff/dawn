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
  /** Its stat block stays, beside the open one. */
  readonly isKept = input(false);
  readonly readonly = input(false);
  /** What could not be saved, such as "Stress" and "Note". */
  readonly notSaved = input<readonly string[]>([]);

  readonly opened = output<void>();
  /** For Minions, how many are defeated. */
  readonly hpMarked = output<number>();
  readonly stressMarked = output<number>();
  readonly retrySave = output<void>();

  readonly first = computed(() => this.entry().creatures[0]);
  /** Says in words what the dimmed row shows. */
  readonly state = computed(() => {
    const { isDefeated, isMinions } = this.entry();
    if (!isDefeated) return '';
    const { hitPointsMarked, hitPointMax } = this.first();
    return isMinions || hitPointsMarked >= hitPointMax ? 'Defeated' : 'Out of the fight';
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
