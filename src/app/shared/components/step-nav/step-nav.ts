import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, viewChild } from '@angular/core';

import { PreferencesService } from '../../../core/services/preferences.service';
import { SheetLayout } from '../../models/preferences.model';
import { FlowTab } from '../../models/flow-step.model';
import { flowPosition, isStepOpen } from '../../utils/flow-steps.utils';
import { isRovingTabKey, nextRovingTabIndex } from '../../utils/roving-tabindex.utils';

/**
 * The step list of character creation and level-up.
 *
 * Classic follows it with Back and Next arrows. Beta shows every step at once and names the current
 * one in a heading below; Back and Next live in `FlowFooter`, so changing step moves focus to that
 * heading instead of leaving it on a button at the bottom of the page.
 */
@Component({
  selector: 'app-step-nav',
  templateUrl: './step-nav.html',
  styleUrls: ['./step-nav.css', './step-nav-beta.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.step-nav--beta]': "layout() === 'beta'", '[class.step-nav--many]': 'tabs().length > 7' },
})
export class StepNav<Id extends string> {
  readonly layout = input<SheetLayout>('classic');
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly trailScroll = viewChild<ElementRef<HTMLElement>>('trailScroll');
  private readonly trailLine = viewChild<ElementRef<HTMLElement>>('trailLine');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  readonly position = computed(() => flowPosition(this.tabs(), this.activeTab(), this.unfinishedSteps()));

  readonly isNextDisabled = computed(() => {
    const next = this.position().next;
    return !next || this.isTabDisabled(next.id);
  });

  constructor() {
    let shown: Id | undefined;
    effect(() => {
      const tabId = this.activeTab();
      const changed = shown !== undefined && shown !== tabId;
      shown = tabId;
      if (this.layout() === 'classic') {
        setTimeout(() => this.scrollActiveTabIntoView(tabId), 0);
      } else if (changed) {
        setTimeout(() => this.moveToStep(), 0);
      }
    });
    effect(() => {
      this.tabs();
      if (this.layout() === 'classic') setTimeout(() => this.updateTrailLineWidth(), 0);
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

  /**
   * Leaves the page alone while the step list is still in view. Not `block: 'nearest'`, which counts
   * the list as visible while the fixed navbar covers it.
   */
  private moveToStep(): void {
    const host = this.host.nativeElement;
    const clearance = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    if (host.getBoundingClientRect().top < clearance) host.scrollIntoView?.({ block: 'start' });
    this.heading()?.nativeElement.focus({ preventScroll: true });
  }

  private updateTrailLineWidth(): void {
    const container = this.trailScroll()?.nativeElement;
    const line = this.trailLine()?.nativeElement;
    if (!container || !line) return;
    line.style.width = `${container.scrollWidth}px`;
  }
}
