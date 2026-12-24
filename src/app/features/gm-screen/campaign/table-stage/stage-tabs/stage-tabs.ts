import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, viewChildren } from '@angular/core';

import { isRovingTabKey, nextRovingTabIndex } from '../../../../../shared/utils/roving-tabindex.utils';
import { StageTab, StageTabId, StageTabMarks } from '../stage-tab.model';

/** The row of tabs. The arrow keys, Home and End move along it, Enter and Space open a tab. */
@Component({
  selector: 'app-stage-tabs',
  templateUrl: './stage-tabs.html',
  styleUrl: './stage-tabs.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StageTabs {
  readonly tabs = input.required<readonly StageTab[]>();
  readonly active = model.required<StageTabId>();
  readonly marks = input<StageTabMarks>({});

  /** What went wrong in a tab out of sight, where a screen reader hears nothing of it. */
  readonly announcement = computed(() =>
    this.tabs()
      .filter(({ id }) => id !== this.active() && this.marks()[id]?.isProblem)
      .map(({ id, label }) => `${label}, ${this.marks()[id]?.text}`)
      .join('. '),
  );

  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('tab');

  onKeydown(event: KeyboardEvent, index: number): void {
    if (!isRovingTabKey(event.key)) return;
    event.preventDefault();
    this.buttons()[nextRovingTabIndex(event.key, index, this.tabs().length)]?.nativeElement.focus();
  }
}
