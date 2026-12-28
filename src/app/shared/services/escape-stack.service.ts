import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject } from '@angular/core';

/** What Escape does to one open thing. `false`: the key was not for it, and the one opened before it gets it. */
export type OnEscape = () => boolean | void;

interface Entry {
  readonly onEscape: OnEscape;
  /** False while what was added stays listed but has nothing for the key to close. */
  readonly isThere: () => boolean;
  readonly isWindow: boolean;
}

/**
 * Everything that is open and closes on Escape, in the order it was opened. One Escape goes to the last one,
 * wherever the focus is. A held key, and one that belongs to an input method, close nothing.
 *
 * What opens calls `add` (a dialog gets this from `appModalFocus`) and removes itself when it is gone.
 * Handle `(keydown.escape)` on an element, with `preventDefault`, only for a use inside that element, such
 * as clearing a search box, never to close something. Two do close something from an element: `BestiaryList`
 * its open stat block, and it stops the key there, so that a dialog around the list stays open; and
 * `RulesLookUp` the rules, after asking `isCovered` whether something opened later comes first.
 *
 * - Forget to join: a handler on an element beats everything opened later, and one on `document` comes
 *   after this list, so what is in the list closes first.
 * - Forget to leave: the dead entry swallows one Escape each time, for as long as the app is open.
 *
 * A dialog that covers the page stays in front of whatever is opened behind it, such as dice that are rolled
 * from inside it.
 */
@Injectable({ providedIn: 'root' })
export class EscapeStack {
  private readonly open: Entry[] = [];
  private readonly dialogs: Entry[] = [];

  constructor() {
    const document = inject(DOCUMENT);
    const onKeydown = (event: KeyboardEvent) => this.onKeydown(event);
    document.addEventListener('keydown', onKeydown);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('keydown', onKeydown));
  }

  /**
   * Call when something opens, and call what this returns when it is gone. `isThere` is for what can stay
   * listed with nothing to close, such as a stat block that no longer covers anything after a resize.
   */
  add(onEscape: OnEscape, isThere: () => boolean = () => true): () => void {
    return addTo(this.open, { onEscape, isThere, isWindow: false });
  }

  /** The same for a window, a sheet, or a mode that lasts until "Done": the browser's Back ends it too, where the page asks {@link closeWindow}. */
  addWindow(close: () => void): () => void {
    return addTo(this.open, { onEscape: close, isThere: () => true, isWindow: true });
  }

  /** The same for a dialog that covers the page. */
  addDialog(close: () => void): () => void {
    return addTo(this.dialogs, { onEscape: close, isThere: () => true, isWindow: true });
  }

  /** For a page that is asked to go back: closes the window in front, or says that there is none. */
  closeWindow(): boolean {
    const front = this.frontFirst().find(({ isWindow }) => isWindow);
    front?.onEscape();
    return front !== undefined;
  }

  /** Whether something lies in front of the one that was added with `onEscape`, or anything at all if that one is not open. */
  isCovered(onEscape: OnEscape): boolean {
    const front = this.frontFirst().at(0);
    return front !== undefined && front.onEscape !== onEscape;
  }

  private onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || event.isComposing) return;
    if (this.frontFirst().some(({ onEscape }) => onEscape() !== false)) event.preventDefault();
  }

  private frontFirst(): Entry[] {
    return [...this.open, ...this.dialogs].reverse().filter(({ isThere }) => isThere());
  }
}

function addTo(list: Entry[], entry: Entry): () => void {
  list.push(entry);
  return () => {
    const at = list.indexOf(entry);
    if (at >= 0) list.splice(at, 1);
  };
}
