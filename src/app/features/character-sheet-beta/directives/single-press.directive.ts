import { DestroyRef, Directive, ElementRef, Renderer2, inject } from '@angular/core';

/** Longer than the gap in a double press, and too short to have read what just appeared. */
const DOUBLE_PRESS_MS = 400;

/**
 * Makes one press count once. Put it on a dialog, or on a button that opens one: the second half of
 * a double press would land on the dialog that the first half opened, where it could close it or
 * even confirm it, and a held Enter would go on pressing.
 */
@Directive({
  selector: '[appSinglePress]',
  host: {
    '(keydown.enter)': 'ignoreHeldKey($event)',
  },
})
export class SinglePress {
  constructor() {
    const createdAt = Date.now();
    const ignoreDoublePress = (event: MouseEvent) => {
      // A click made with the keyboard has no `detail`.
      if (event.detail === 0 || Date.now() - createdAt > DOUBLE_PRESS_MS) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const host: HTMLElement = inject(ElementRef).nativeElement;
    const renderer = inject(Renderer2);
    // `mousedown` too, or it would take the focus off the dialog.
    const stopListening = ['mousedown', 'click'].map(name =>
      renderer.listen(host, name, ignoreDoublePress, { capture: true }));
    inject(DestroyRef).onDestroy(() => stopListening.forEach(stop => stop()));
  }

  protected ignoreHeldKey(event: Event): void {
    if ((event as KeyboardEvent).repeat) event.preventDefault();
  }
}
