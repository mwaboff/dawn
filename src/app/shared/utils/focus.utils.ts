import { ElementRef, Injector, afterNextRender } from '@angular/core';

/** Moves focus once the change just made is on screen, e.g. when the button that was pressed is gone. */
export function focusAfterRender(target: () => ElementRef<HTMLElement> | undefined, injector: Injector): void {
  afterNextRender(() => target()?.nativeElement.focus(), { injector });
}

/** The same, for a target that may be off screen: brings it to the middle, clear of bars at the edges. */
export function focusCentered(target: () => HTMLElement | null | undefined, injector: Injector): void {
  afterNextRender(() => {
    const element = target();
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: 'center' });
  }, { injector });
}
