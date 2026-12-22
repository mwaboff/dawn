import { ElementRef, Injector, afterNextRender } from '@angular/core';

/** Moves focus once the change just made is on screen, e.g. when the button that was pressed is gone. */
export function focusAfterRender(target: () => ElementRef<HTMLElement> | undefined, injector: Injector): void {
  afterNextRender(() => target()?.nativeElement.focus(), { injector });
}
