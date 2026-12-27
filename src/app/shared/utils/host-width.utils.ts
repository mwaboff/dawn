import { DestroyRef, ElementRef, Injector, Signal, afterNextRender, inject, signal } from '@angular/core';

/**
 * How wide the calling component is, in px, for a layout that follows its own width and not the window's.
 * Known before the first paint, and 0 until then. While the component is not displayed it stays as it was, so
 * that the component comes back with the same layout.
 */
export function hostWidth(): Signal<number> {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const destroyRef = inject(DestroyRef);
  const injector = inject(Injector);
  const width = signal(0);
  const measure = () => width.update(last => host.clientWidth || last);

  afterNextRender(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    // Only after the page has taken in the same change. When a tablet is turned, there is the old layout in the new window
    // for a moment, and the component would be too narrow in that.
    const observer = new ResizeObserver(() => afterNextRender(measure, { injector }));
    observer.observe(host);
    destroyRef.onDestroy(() => observer.disconnect());
  });
  return width.asReadonly();
}
