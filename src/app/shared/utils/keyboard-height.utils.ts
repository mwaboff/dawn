import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, PLATFORM_ID, Signal, computed, inject, signal } from '@angular/core';

/**
 * How much of the window's foot a phone's keyboard covers, in px: what is docked there has to move up by as
 * much. Call it where `inject` works.
 */
export function keyboardHeight(): Signal<number> {
  const height = signal(0);
  const view = isPlatformBrowser(inject(PLATFORM_ID)) ? window.visualViewport : null;
  if (!view) return height.asReadonly();

  const measure = () => {
    // Zoomed in by hand, the visible part is smaller without any keyboard.
    const covered = view.scale > 1.01 ? 0 : window.innerHeight - view.height - view.offsetTop;
    height.set(Math.max(0, Math.round(covered)));
  };
  view.addEventListener('resize', measure);
  view.addEventListener('scroll', measure);
  inject(DestroyRef).onDestroy(() => {
    view.removeEventListener('resize', measure);
    view.removeEventListener('scroll', measure);
  });
  measure();
  return height.asReadonly();
}

/** How much of the foot of an element it covers. What lies below that, such as a tab bar, is covered first. */
export function keyboardOver(element: HTMLElement): Signal<number> {
  const height = keyboardHeight();
  return computed(() => (height() === 0 ? 0 : Math.max(0, Math.round(height() - (window.innerHeight - element.getBoundingClientRect().bottom)))));
}

/**
 * Changes when a keyboard comes or goes, not with every px that a phone moves it. For whatever scrolls then:
 * otherwise it would pull the user back from where they have scrolled to.
 */
export function keyboardStep(height: Signal<number>): Signal<number> {
  return computed(() => Math.ceil(height() / 80));
}
