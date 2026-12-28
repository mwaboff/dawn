import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDragMove, CdkDragStart, CdkDropList } from '@angular/cdk/drag-drop';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, model, output, signal, viewChild, viewChildren } from '@angular/core';

import { DeliberateTaps } from '../../../../../shared/services/deliberate-taps.service';
import { EscapeStack } from '../../../../../shared/services/escape-stack.service';
import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { isRovingTabKey, nextRovingTabIndex } from '../../../../../shared/utils/roving-tabindex.utils';
import { StageTab, StageTabId, StageTabMarks } from '../stage-tab.model';
import { TabMove } from '../tab-order';
import { ReorderIcon } from './reorder-icon';

/**
 * The row of tabs. The arrow keys, Home and End move along it, Enter and Space open a tab.
 *
 * A tab is moved by dragging it, after a long press on a touch screen. "Reorder" gives each tab two buttons
 * instead, for touch and keyboard. The host keeps the order.
 */
@Component({
  selector: 'app-stage-tabs',
  templateUrl: './stage-tabs.html',
  styleUrl: './stage-tabs.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkDrag, CdkDragHandle, CdkDropList, ReorderIcon],
  host: { '[class.is-bar]': 'isBar()', '(pointerdown)': 'onPress()', '(keydown)': 'onKeyPress()' },
})
export class StageTabs {
  readonly tabs = input.required<readonly StageTab[]>();
  readonly active = model.required<StageTabId>();
  readonly marks = input<StageTabMarks>({});
  /** The tabs are not in their first order, so there is something to reset. */
  readonly isReordered = input.required<boolean>();
  /** A bar at the bottom of a phone. Its host has the button that starts a change of order. */
  readonly isBar = input(false);

  readonly moved = output<TabMove>();
  readonly orderReset = output<void>();
  /** A bar is done with a change of order. Its host takes the focus back. */
  readonly reorderFinished = output<void>();

  readonly isReordering = signal(false);
  /** The last change of order, for a screen reader. */
  protected readonly change = signal('');
  /** A touch starts a drag after a long press, so that a tap opens the tab and a swipe scrolls. */
  protected readonly dragStartDelay = { touch: 300, mouse: 0 };
  /** Shifts the dragged tab back into the row, when the pointer has gone on past an end. */
  protected readonly nudge = signal(0);

  /** What went wrong in a tab out of sight, where a screen reader hears nothing of it. */
  readonly announcement = computed(() =>
    this.tabs()
      .filter(({ id }) => id !== this.active() && this.marks()[id]?.isProblem)
      .map(({ id, label }) => `${label}, ${this.marks()[id]?.text}`)
      .join('. '),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly taps = inject(DeliberateTaps);
  private readonly injector = inject(Injector);
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');
  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');
  private readonly reorderButton = viewChild<ElementRef<HTMLButtonElement>>('reorder');
  /** Set from the start of a drag until the next press, so that letting go doesn't open the tab. */
  private hasDragged = false;
  private readonly escapeStack = inject(EscapeStack);
  /** Set while a tab is being dragged, which is in the list so that Escape closes nothing then. */
  private endDrag?: () => void;
  private focusedBeforePress: HTMLElement | null = null;
  /** How far the dragged tab can go to each side and still be in the row. */
  private reach = { left: 0, right: 0 };

  constructor() {
    // A change of layout can take away the tab that has the focus. It goes to the one that is shown.
    effect(() => {
      this.tabs();
      if (!this.host.contains(this.document.activeElement)) return;
      afterNextRender(() => {
        if (this.document.activeElement !== this.document.body) return;
        this.host.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], [data-move][aria-disabled="false"]')?.focus();
      }, { injector: this.injector });
    });

    effect(onCleanup => {
      if (this.isReordering()) onCleanup(this.escapeStack.addWindow(() => this.finishReordering()));
    });
    inject(DestroyRef).onDestroy(() => this.endDrag?.());
  }

  onKeydown(event: KeyboardEvent, index: number): void {
    if (!isRovingTabKey(event.key)) return;
    event.preventDefault();
    this.buttons()[nextRovingTabIndex(event.key, index, this.tabs().length)]?.nativeElement.focus();
  }

  /** A bar lies where the sheets of a phone have their buttons. The second tap of two on one of those is not for a tab. */
  protected open(id: StageTabId, event: MouseEvent): void {
    const isSecondTap = this.isBar() && event.detail > 0 && this.taps.isHasty(event, this.host);
    if (!this.hasDragged && !isSecondTap) this.active.set(id);
  }

  startReordering(): void {
    this.change.set('');
    this.isReordering.set(true);
    afterNextRender(() => this.host.querySelector<HTMLElement>('[data-move][aria-disabled="false"]')?.focus(), { injector: this.injector });
  }

  protected finishReordering(): void {
    const hadFocus = this.host.contains(this.document.activeElement);
    this.isReordering.set(false);
    if (!hadFocus) return;
    if (this.isBar()) this.reorderFinished.emit();
    else focusAfterRender(() => this.reorderButton(), this.injector);
  }

  protected resetOrder(): void {
    if (!this.isReordered()) return;
    this.orderReset.emit();
    afterNextRender(() => this.change.set(`Order reset: ${this.tabs().map(tab => tab.label).join(', ')}`), { injector: this.injector });
  }

  /** Moves a tab, then puts the focus on `focusAfter`: moving an element on the page takes the focus off it. */
  protected move(from: number, to: number, focusAfter = this.document.activeElement as HTMLElement | null): void {
    const tab = this.tabs()[from];
    if (from === to || to < 0 || to >= this.tabs().length) {
      focusAfter?.focus({ preventScroll: true });
      return;
    }
    const others = this.tabs().filter(other => other !== tab);
    this.moved.emit({ id: tab.id, before: others[to]?.id ?? null });
    afterNextRender(() => {
      focusAfter?.focus({ preventScroll: true });
      this.change.set(`${tab.label} is now tab ${this.tabs().indexOf(tab) + 1} of ${this.tabs().length}`);
    }, { injector: this.injector });
  }

  protected onPress(): void {
    this.hasDragged = false;
    this.focusedBeforePress = this.document.activeElement as HTMLElement | null;
  }

  /** Returns nothing: a `false` from a listener would cancel the key. */
  protected onKeyPress(): void {
    this.hasDragged = false;
  }

  protected onDragStart({ source }: CdkDragStart): void {
    this.hasDragged = true;
    this.endDrag?.();
    this.endDrag = this.escapeStack.add(() => undefined);
    const row = this.row().nativeElement.getBoundingClientRect();
    const tab = source.getPlaceholderElement().getBoundingClientRect();
    this.reach = { left: row.left - tab.left, right: row.right - tab.right };
    this.nudge.set(0);
  }

  /**
   * Keeps the dragged tab in the row. Only what is drawn is held back: the CDK's boundary would hold the
   * pointer too, and then a wide tab cannot reach a narrow one at the end.
   */
  protected onDragMove({ distance }: CdkDragMove): void {
    this.nudge.set(Math.min(this.reach.right, Math.max(this.reach.left, distance.x)) - distance.x);
  }

  /** A drag takes the focus. It goes back to the notes, say, or else to the tab that was dragged. */
  protected onDrop({ previousIndex, currentIndex, item }: CdkDragDrop<unknown>): void {
    this.endDrag?.();
    const before = this.focusedBeforePress;
    const isElsewhere = before && before !== this.document.body && !this.host.contains(before);
    this.move(previousIndex, currentIndex, isElsewhere ? before : item.element.nativeElement.querySelector('button'));
  }
}
