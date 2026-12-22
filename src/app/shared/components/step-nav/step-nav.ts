import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, viewChild } from '@angular/core';

import { PreferencesService } from '../../../core/services/preferences.service';
import { FlowTab } from '../../models/flow-step.model';
import { flowPosition, isStepOpen } from '../../utils/flow-steps.utils';
import { isRovingTabKey, nextRovingTabIndex } from '../../utils/roving-tabindex.utils';

/** The step list of character creation and level-up, with its Back and Next arrows. */
@Component({
  selector: 'app-step-nav',
  templateUrl: './step-nav.html',
  styleUrl: './step-nav.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepNav<Id extends string> {
  readonly tabs = input.required<readonly FlowTab<Id>[]>();
  readonly activeTab = input.required<Id>();
  readonly completedSteps = input.required<ReadonlySet<Id>>();
  /** Steps that keep later ones closed. Not always "not completed": an optional step holds up nothing. */
  readonly unfinishedSteps = input.required<ReadonlySet<string>>();
  readonly ariaLabel = input.required<string>();
  /** Keeps tab and panel ids unique per flow: `lu-` gives `lu-tab-review` and `lu-panel-review`. */
  readonly idPrefix = input('');
  /** Holds the player on the current step, e.g. while the flow is being saved. */
  readonly locked = input(false);
  /** Says under the arrows why Next is closed. Leave unset to say nothing there. */
  readonly blockedText = input<string | null>();
  readonly tabSelected = output<Id>();

  private readonly preferences = inject(PreferencesService);

  private readonly trailScroll = viewChild<ElementRef<HTMLElement>>('trailScroll');
  private readonly trailLine = viewChild<ElementRef<HTMLElement>>('trailLine');

  readonly position = computed(() => flowPosition(this.tabs(), this.activeTab(), this.unfinishedSteps()));

  readonly isNextDisabled = computed(() => {
    const next = this.position().next;
    return !next || this.isTabDisabled(next.id);
  });

  constructor() {
    effect(() => {
      const tabId = this.activeTab();
      setTimeout(() => this.scrollActiveTabIntoView(tabId), 0);
    });
    effect(() => {
      this.tabs();
      setTimeout(() => this.updateTrailLineWidth(), 0);
    });
  }

  isTabDisabled(tabId: Id): boolean {
    if (this.locked()) return tabId !== this.activeTab();
    return !isStepOpen(this.tabs(), this.activeTab(), tabId, this.unfinishedSteps());
  }

  isTabCompleted(tabId: Id): boolean {
    return this.completedSteps().has(tabId);
  }

  selectTab(tabId: Id): void {
    if (!this.isTabDisabled(tabId)) {
      this.tabSelected.emit(tabId);
    }
  }

  onTabKeydown(event: KeyboardEvent, index: number): void {
    const tabs = this.tabs();
    if (isRovingTabKey(event.key)) {
      event.preventDefault();
      const nextIndex = nextRovingTabIndex(event.key, index, tabs.length, i => this.isTabDisabled(tabs[i].id));
      this.tabElement(tabs[nextIndex].id)?.focus();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectTab(tabs[index].id);
    }
  }

  goToPrevious(): void {
    const previous = this.position().previous;
    if (previous) this.tabSelected.emit(previous.id);
  }

  goToNext(): void {
    const next = this.position().next;
    if (next && !this.isNextDisabled()) this.tabSelected.emit(next.id);
  }

  private tabElement(tabId: Id): HTMLElement | null {
    return this.trailScroll()?.nativeElement.querySelector<HTMLElement>(`#${this.idPrefix()}tab-${tabId}`) ?? null;
  }

  private scrollActiveTabIntoView(tabId: Id): void {
    const behavior = this.preferences.effectiveMotion() === 'reduced' ? 'auto' : 'smooth';
    this.tabElement(tabId)?.scrollIntoView?.({ behavior, inline: 'center', block: 'nearest' });
  }

  private updateTrailLineWidth(): void {
    const container = this.trailScroll()?.nativeElement;
    const line = this.trailLine()?.nativeElement;
    if (!container || !line) return;
    line.style.width = `${container.scrollWidth}px`;
  }
}
