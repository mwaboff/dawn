import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, model, output, signal, viewChild, viewChildren } from '@angular/core';

import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { isRovingTabKey, nextRovingTabIndex } from '../../../../../shared/utils/roving-tabindex.utils';
import { StageTab, StageTabId, StageTabMarks } from '../stage-tab.model';
import { TabMove } from '../tab-order';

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
  imports: [CdkDrag, CdkDragHandle, CdkDropList],
  host: { '(pointerdown)': 'onPress()', '(keydown)': 'onKeyPress()' },
})
export class StageTabs {
  readonly tabs = input.required<readonly StageTab[]>();
  readonly active = model.required<StageTabId>();
  readonly marks = input<StageTabMarks>({});

  readonly moved = output<TabMove>();
  readonly orderReset = output<void>();

  protected readonly isReordering = signal(false);
  /** The last change of order, for a screen reader. */
  protected readonly change = signal('');
  /** A touch starts a drag after a long press, so that a tap opens the tab and a swipe scrolls. */
  protected readonly dragStartDelay = { touch: 300, mouse: 0 };

  /** What went wrong in a tab out of sight, where a screen reader hears nothing of it. */
  readonly announcement = computed(() =>
    this.tabs()
      .filter(({ id }) => id !== this.active() && this.marks()[id]?.isProblem)
      .map(({ id, label }) => `${label}, ${this.marks()[id]?.text}`)
      .join('. '),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');
  private readonly reorderButton = viewChild<ElementRef<HTMLButtonElement>>('reorder');
  /** Set from the start of a drag until the next press, so that letting go doesn't open the tab. */
  private hasDragged = false;
  private focusedBeforePress: HTMLElement | null = null;

  constructor() {
    effect(onCleanup => {
      if (!this.isReordering()) return;
      const onKeydown = (event: KeyboardEvent) => this.onKeydownWhileReordering(event);
      // Before everything else on the page: Escape ends reordering first.
      this.document.addEventListener('keydown', onKeydown, true);
      onCleanup(() => this.document.removeEventListener('keydown', onKeydown, true));
    });
  }

  onKeydown(event: KeyboardEvent, index: number): void {
    if (!isRovingTabKey(event.key)) return;
    event.preventDefault();
    this.buttons()[nextRovingTabIndex(event.key, index, this.tabs().length)]?.nativeElement.focus();
  }

  protected open(id: StageTabId): void {
    if (!this.hasDragged) this.active.set(id);
  }

  protected startReordering(): void {
    this.change.set('');
    this.isReordering.set(true);
    afterNextRender(() => this.host.querySelector<HTMLElement>('[data-move][aria-disabled="false"]')?.focus(), { injector: this.injector });
  }

  protected finishReordering(): void {
    const hadFocus = this.host.contains(this.document.activeElement);
    this.isReordering.set(false);
    if (hadFocus) focusAfterRender(() => this.reorderButton(), this.injector);
  }

  protected resetOrder(): void {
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

  protected onDragStart(): void {
    this.hasDragged = true;
  }

  /** A drag takes the focus. It goes back to the notes, say, or else to the tab that was dragged. */
  protected onDrop({ previousIndex, currentIndex, item }: CdkDragDrop<unknown>): void {
    const before = this.focusedBeforePress;
    const isElsewhere = before && before !== this.document.body && !this.host.contains(before);
    this.move(previousIndex, currentIndex, isElsewhere ? before : item.element.nativeElement.querySelector('button'));
  }

  private onKeydownWhileReordering(event: KeyboardEvent): void {
    // What lies over the row answers its own Escape: a dialog, or a character that has made the row inert.
    const isCovered = (event.target as Element).closest?.('[aria-modal="true"]') || this.host.closest('[inert]');
    if (event.key !== 'Escape' || event.defaultPrevented || isCovered) return;
    event.preventDefault();
    this.finishReordering();
  }
}
