import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, PLATFORM_ID,
  booleanAttribute, computed, effect, inject, input, signal, viewChild,
} from '@angular/core';

import { JournalTextEditing } from './journal-text-editing';

/**
 * The one row of buttons for all the text boxes of an editor, with the list of pages while a link is
 * written. Buttons put inside the tag join the row.
 *
 * `docked`, for a phone: put it last in a column that fills the window, with the part above it scrolling;
 * it then stays above the keyboard. Otherwise put it first in the part that scrolls; it stays at the top.
 */
@Component({
  selector: 'app-journal-textarea-bar',
  templateUrl: './journal-textarea-bar.html',
  styleUrl: './journal-textarea-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-docked]': 'docked()',
    '[style.margin-bottom.px]': 'lift() || null',
    '(mousedown)': 'keepFocus($event)',
    '(focusout)': 'onFocusOut($event)',
  },
})
export class JournalTextareaBar {
  readonly docked = input(false, { transform: booleanAttribute });
  /** Shows "Hide the selected lines from players", which makes the box in use emit `hideLines`. */
  readonly hides = input(false, { transform: booleanAttribute });

  protected readonly editing = inject(JournalTextEditing);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly find = viewChild<ElementRef<HTMLInputElement>>('find');

  /** How much of the window's foot the phone's keyboard covers, in px. */
  private readonly keyboard = signal(0);
  protected readonly lift = computed(() => (this.docked() ? this.keyboard() : 0));

  protected readonly emptyText = computed(() =>
    this.editing.box()?.pages().length ? 'No page with that name.' : 'No pages to link to yet.',
  );

  constructor() {
    effect(() => this.find()?.nativeElement.focus());
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const destroyRef = inject(DestroyRef);
      this.followKeyboard(destroyRef);
      this.keepTextInPlace(destroyRef);
    }
  }

  protected toggleSearch(): void {
    this.editing.toggleSearch();
    // Now, not after the next round: a phone only keeps its keyboard up for a focus made during the tap.
    this.changes.detectChanges();
    this.find()?.nativeElement.focus();
  }

  protected onFindKey(event: KeyboardEvent): void {
    this.editing.onListKey(event);
  }

  /** A press must leave the focus and the selection where they are, and the keyboard open. */
  protected keepFocus(event: MouseEvent): void {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  }

  protected onFocusOut(event: FocusEvent): void {
    const stays = this.host.nativeElement.contains(event.relatedTarget as Node | null);
    if (!stays && this.editing.link()?.isSearch) this.editing.link.set(null);
  }

  /**
   * Docked, the list of pages takes its room from the part above, which would hide the line being
   * written. So that part scrolls by as much as the bar grows or shrinks.
   */
  private keepTextInPlace(destroyRef: DestroyRef): void {
    if (typeof ResizeObserver === 'undefined') return;
    const host = this.host.nativeElement;
    let height: number | null = null;
    const observer = new ResizeObserver(() => {
      const above = host.previousElementSibling;
      if (this.docked() && above && height !== null) above.scrollTop += host.offsetHeight - height;
      height = host.offsetHeight;
    });
    observer.observe(host);
    destroyRef.onDestroy(() => observer.disconnect());
  }

  private followKeyboard(destroyRef: DestroyRef): void {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      // Zoomed in by hand, the visible part is smaller without any keyboard.
      const covered = view.scale > 1.01 ? 0 : window.innerHeight - view.height - view.offsetTop;
      this.keyboard.set(Math.max(0, Math.round(covered)));
    };
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    destroyRef.onDestroy(() => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
    });
    measure();
  }
}
