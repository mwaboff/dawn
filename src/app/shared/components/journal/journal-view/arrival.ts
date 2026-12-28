import { ElementRef, Signal, afterRenderEffect, inject, untracked } from '@angular/core';

import { JournalStep } from '../journal-place';

/** What {@link JournalArrival} needs to know of the Journal view that it is in. */
export interface ViewForArrival {
  /** What scrolls. */
  readonly main: Signal<ElementRef<HTMLElement> | undefined>;
  readonly at: Signal<JournalStep>;
  /** The text of the place is loaded. */
  readonly isThere: () => boolean;
  /** The place is read from its end, where the newest stands. */
  readonly beginsAtEnd: () => boolean;
}

/** Brings the focus and the scroll place along when the user goes somewhere in the Journal. Make it where the view is made. */
export class JournalArrival {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private arrivedIn: HTMLElement | undefined;
  private arrivedAt: JournalStep | undefined;
  private isSettled = false;

  constructor(private readonly view: ViewForArrival) {
    afterRenderEffect(() => {
      const at = view.at();
      const main = view.main()?.nativeElement;
      const isThere = view.isThere();
      if (main) untracked(() => this.arrive(main, at, isThere));
    });
  }

  /** Takes the focus along at once, and finds the part or the old scroll place when the text is there. */
  private arrive(main: HTMLElement, at: JournalStep, isThere: boolean): void {
    // It is another element after the editor has closed.
    if (at !== this.arrivedAt || main !== this.arrivedIn) {
      if (this.arrivedAt && this.canTakeFocus(main)) main.focus({ preventScroll: true });
      this.arrivedIn = main;
      this.arrivedAt = at;
      this.isSettled = false;
      main.scrollTop = 0;
    }
    if (!isThere || this.isSettled) return;
    this.isSettled = true;
    const part = at.kind === 'page' && at.partId
      && Array.from(main.querySelectorAll<HTMLElement>('[data-part]')).find(element => element.dataset['part'] === at.partId);
    if (part) part.scrollIntoView({ block: 'nearest' });
    else main.scrollTop = this.view.beginsAtEnd() ? main.scrollHeight : at.scroll ?? 0;
  }

  /** Not from a text box, and not from another part of the page, such as the search of the rules. */
  private canTakeFocus(main: HTMLElement): boolean {
    const focused = document.activeElement;
    return !focused || focused === document.body || (this.host.contains(focused) && !main.contains(focused) && !focused.matches('textarea'));
  }
}
