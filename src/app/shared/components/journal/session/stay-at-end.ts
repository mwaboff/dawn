import { DestroyRef, ElementRef, Injector, afterNextRender, inject } from '@angular/core';

/** Not only at the last pixel: a finger seldom scrolls that far. */
const NEAR = 48;

/**
 * Whoever reads the end of something that grows stays at the end, also when a keyboard takes room below it. Whoever has
 * scrolled up is left alone. Call it where `inject` works, in the component that grows.
 *
 * @param isOn asked each time
 */
export function stayAtEnd(isOn: () => boolean): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => {
    const scroller = scrollerOf(host);
    if (!scroller) return;
    let isAtEnd = isNearEnd(scroller);
    const onScroll = () => (isAtEnd = isNearEnd(scroller));
    const observer = new ResizeObserver(() => {
      if (isAtEnd && isOn()) scroller.scrollTop = scroller.scrollHeight;
    });
    scroller.addEventListener('scroll', onScroll, { passive: true });
    observer.observe(host);
    observer.observe(scroller);
    destroyRef.onDestroy(() => {
      scroller.removeEventListener('scroll', onScroll);
      observer.disconnect();
    });
  }, { injector: inject(Injector) });
}

function isNearEnd({ scrollHeight, scrollTop, clientHeight }: HTMLElement): boolean {
  return scrollHeight - scrollTop - clientHeight < NEAR;
}

function scrollerOf(element: HTMLElement): HTMLElement | null {
  let parent = element.parentElement;
  while (parent && !['auto', 'scroll'].includes(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
  return parent;
}
