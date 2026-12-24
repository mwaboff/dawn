import { DestroyRef, ElementRef, Signal, afterNextRender, inject, signal } from '@angular/core';

/**
 * How wide the calling component is, in px, for a layout that follows its own width and not the window's.
 * Known before the first paint, and 0 until then. While the component is not displayed it stays as it was, so
 * that the component comes back with the same layout.
 */
export function hostWidth(): Signal<number> {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const destroyRef = inject(DestroyRef);
  const width = signal(0);
  const measure = () => width.update(last => host.clientWidth || last);

  afterNextRender(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    destroyRef.onDestroy(() => observer.disconnect());
  });
  return width.asReadonly();
}
