import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, PLATFORM_ID,
  afterRenderEffect, booleanAttribute, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';

import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { JournalTextEditing } from './journal-text-editing';
import { hangList, revealLine, showChoice } from './keep-in-sight';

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

  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  protected readonly editing = inject(JournalTextEditing);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly find = viewChild<ElementRef<HTMLInputElement>>('find');

  /** How much of the window's foot the phone's keyboard covers, in px. */
  private readonly keyboard = signal(0);
  protected readonly lift = computed(() => (this.docked() ? this.keyboard() : 0));
  /** Changes when a keyboard comes or goes, not with every px that a phone moves it. */
  private readonly keyboardStep = computed(() => Math.ceil(this.lift() / 80));
  /** How far the part above was scrolled to keep the line in sight, to be given back. */
  private scrolled = 0;

  protected readonly emptyText = computed(() =>
    this.editing.box()?.pages().length ? 'No page with that name.' : 'No pages to link to yet.',
  );

  constructor() {
    effect(() => this.find()?.nativeElement.focus());
    // Whatever takes room, or is typed with the list open, must leave the line being written in sight.
    afterRenderEffect(() => {
      this.editing.link();
      this.editing.choices();
      this.keyboardStep();
      untracked(() => (this.docked() ? this.keepLineInSight() : this.placeList()));
    });
    afterRenderEffect(() => {
      const at = this.editing.highlighted();
      this.editing.choices();
      const list = this.host.nativeElement.querySelector<HTMLElement>('.list');
      const choice = list?.children[at] as HTMLElement | undefined;
      if (list && choice) showChoice(list, choice);
    });
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const destroyRef = inject(DestroyRef);
      this.followKeyboard(destroyRef);
      this.followScrolling(destroyRef);
    }
  }

  protected toggleSearch(): void {
    this.editing.toggleSearch();
    // Now, not after the next round: a phone only keeps its keyboard up for a focus made during the tap.
    this.changes.detectChanges();
    this.find()?.nativeElement.focus();
  }

  /** Once for a double tap: by then the caret stands in another line, which nobody chose. */
  protected hideSelected(event: MouseEvent): void {
    if (!isSecondClick(event)) this.editing.box()?.hideSelected();
  }

  // Not called from the template directly: a listener that yields `false` cancels the key.
  protected onFindKey(event: KeyboardEvent): void {
    // Ctrl+K again closes the list, as in the box, and goes no further.
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.editing.toggleSearch();
    } else {
      this.editing.onListKey(event);
    }
  }

  /** A press must leave the focus and the selection where they are, and the keyboard open. */
  protected keepFocus(event: MouseEvent): void {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  }

  protected onFocusOut(event: FocusEvent): void {
    const stays = this.host.nativeElement.contains(event.relatedTarget as Node | null);
    if (!stays && this.editing.link()?.isSearch) this.editing.link.set(null);
  }

  /** Docked: the list and the keyboard take their room from the part above, which scrolls to make up. */
  private keepLineInSight(): void {
    const above = this.host.nativeElement.previousElementSibling;
    if (!above) return;
    above.scrollTop -= this.scrolled;
    this.scrolled = 0;
    const box = this.editing.box();
    const link = this.editing.link();
    if (box && (link || this.lift()) && (link?.isSearch || box.hasFocus())) {
      this.scrolled = revealLine(above, box.caretLine());
    }
  }

  /** Not docked: the list hangs over the text, so it goes where the line being written isn't. */
  private placeList(): void {
    const list = this.host.nativeElement.querySelector<HTMLElement>('.pages');
    const box = this.editing.box();
    if (list && box) hangList(list, this.host.nativeElement, box.caretLine());
  }

  private followScrolling(destroyRef: DestroyRef): void {
    const onScroll = () => {
      if (!this.docked() && this.editing.link()) this.placeList();
    };
    // Scrolling doesn't bubble: listen on the way down.
    document.addEventListener('scroll', onScroll, true);
    destroyRef.onDestroy(() => document.removeEventListener('scroll', onScroll, true));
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
