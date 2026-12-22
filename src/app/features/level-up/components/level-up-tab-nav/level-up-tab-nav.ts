import { Component, input, output, computed, effect, viewChild, ElementRef, ChangeDetectionStrategy, inject } from '@angular/core';
import { LevelUpTab, LevelUpTabId } from '../../models/level-up.model';
import { unfinishedSteps } from '../../utils/level-up-steps.utils';
import { PreferencesService } from '../../../../core/services/preferences.service';
import { isRovingTabKey, nextRovingTabIndex } from '../../../../shared/utils/roving-tabindex.utils';

@Component({
  selector: 'app-level-up-tab-nav',
  templateUrl: './level-up-tab-nav.html',
  styleUrl: './level-up-tab-nav.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelUpTabNav {
  readonly tabs = input.required<LevelUpTab[]>();
  readonly activeTab = input.required<LevelUpTabId>();
  readonly completedSteps = input.required<Set<LevelUpTabId>>();
  readonly tradeUnfinished = input<boolean>(false);
  /** Holds the player on the current step, e.g. while the level-up is being saved. */
  readonly locked = input<boolean>(false);
  readonly tabSelected = output<LevelUpTabId>();

  private readonly preferences = inject(PreferencesService);

  private readonly trailScroll = viewChild<ElementRef<HTMLElement>>('trailScroll');
  private readonly trailLine = viewChild<ElementRef<HTMLElement>>('trailLine');

  private readonly activeIndex = computed(() =>
    this.tabs().findIndex((t) => t.id === this.activeTab())
  );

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

  readonly isFirstStep = computed(() => this.activeIndex() === 0);
  readonly isLastStep = computed(() => this.activeIndex() === this.tabs().length - 1);

  private readonly unfinished = computed(() =>
    unfinishedSteps(this.tabs(), this.completedSteps(), this.tradeUnfinished())
  );

  readonly isNextDisabled = computed(() => {
    const next = this.tabs()[this.activeIndex() + 1];
    return !next || this.isTabDisabled(next.id);
  });

  /** The step holding up Next, named so a disabled button is never a dead end. */
  readonly blockingStep = computed(() =>
    this.isNextDisabled() && !this.isLastStep() ? this.unfinished()[0]?.label : undefined
  );

  readonly activeLabel = computed(() => {
    const tab = this.tabs()[this.activeIndex()];
    return tab?.label ?? '';
  });

  readonly nextLabel = computed(() => {
    const tabs = this.tabs();
    const next = tabs[this.activeIndex() + 1];
    return next?.label ?? '';
  });

  readonly prevLabel = computed(() => {
    const tabs = this.tabs();
    const prev = tabs[this.activeIndex() - 1];
    return prev?.label ?? '';
  });

  isTabDisabled(tabId: LevelUpTabId): boolean {
    if (this.locked()) return tabId !== this.activeTab();
    const targetIndex = this.tabs().findIndex((t) => t.id === tabId);
    if (targetIndex <= this.activeIndex()) return false;
    return this.unfinished().some(step => this.tabs().indexOf(step) < targetIndex);
  }

  isTabCompleted(tabId: LevelUpTabId): boolean {
    return this.completedSteps().has(tabId);
  }

  getTabIndex(tabId: LevelUpTabId): number {
    return tabId === this.activeTab() ? 0 : -1;
  }

  selectTab(tabId: LevelUpTabId): void {
    if (!this.isTabDisabled(tabId)) {
      this.tabSelected.emit(tabId);
    }
  }

  onTabKeydown(event: KeyboardEvent, index: number): void {
    const tabs = this.tabs();
    if (isRovingTabKey(event.key)) {
      event.preventDefault();
      const nextIndex = nextRovingTabIndex(event.key, index, tabs.length, i =>
        this.isTabDisabled(tabs[i].id),
      );
      this.focusTabAt(nextIndex);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectTab(tabs[index].id);
    }
  }

  private focusTabAt(index: number): void {
    const container = this.trailScroll()?.nativeElement;
    const tabs = this.tabs();
    const target = tabs[index];
    if (!container || !target) return;
    container.querySelector<HTMLButtonElement>(`#lu-tab-${target.id}`)?.focus();
  }

  goToPrevious(): void {
    const tabs = this.tabs();
    const prev = tabs[this.activeIndex() - 1];
    if (prev) this.tabSelected.emit(prev.id);
  }

  goToNext(): void {
    if (!this.isNextDisabled()) {
      const tabs = this.tabs();
      const next = tabs[this.activeIndex() + 1];
      if (next) this.tabSelected.emit(next.id);
    }
  }

  private scrollActiveTabIntoView(tabId: LevelUpTabId): void {
    const container = this.trailScroll()?.nativeElement;
    if (!container) return;
    const tabElement = container.querySelector<HTMLElement>(`#lu-tab-${tabId}`);
    const behavior = this.preferences.effectiveMotion() === 'reduced' ? 'auto' : 'smooth';
    tabElement?.scrollIntoView?.({ behavior, inline: 'center', block: 'nearest' });
  }

  private updateTrailLineWidth(): void {
    const container = this.trailScroll()?.nativeElement;
    const line = this.trailLine()?.nativeElement;
    if (!container || !line) return;
    line.style.width = `${container.scrollWidth}px`;
  }
}
