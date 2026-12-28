import { Location } from '@angular/common';
import { DestroyRef, afterRenderEffect, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { fromEvent, merge, take, timer } from 'rxjs';

/** For what loads after the page itself and makes it longer. */
const SETTLES_MS = 10_000;

/** What the page's entry of the browser's history has besides the router's own. */
interface WithPlace {
  readonly scrolledTo?: number;
}

/**
 * For a page that scrolls with the window. Whoever follows a link on it and comes back, with the browser's Back or a step
 * back in the history, finds it as far down as they left it. Opened anew it begins at its top. Call it where `inject` works.
 *
 * @param isDrawn what the page is about has been loaded
 */
export function keepScrollPlace(isDrawn: () => boolean): void {
  const [location, router, destroyRef] = [inject(Location), inject(Router), inject(DestroyRef)];

  router.events.pipe(takeUntilDestroyed()).subscribe(event => {
    // With the browser's own Back or Forward it is at another entry by now.
    if (!(event instanceof NavigationStart) || event.navigationTrigger !== 'imperative') return;
    const place: WithPlace = { scrolledTo: window.scrollY };
    location.replaceState(location.path(true), '', { ...(location.getState() as object | null), ...place });
  });

  const top = placeOnArrival(router, location);
  if (top === undefined) return;
  let hasArrived = false;
  afterRenderEffect(() => {
    if (hasArrived || !isDrawn()) return;
    hasArrived = true;
    const goThere = () => window.scrollTo({ top, behavior: 'instant' });
    goThere();
    if (top === 0) return;

    // The page can still be too short, or get longer above what was in sight.
    const growth = new ResizeObserver(goThere);
    growth.observe(document.body);
    merge(...['wheel', 'touchstart', 'pointerdown', 'keydown'].map(type => fromEvent(window, type)), timer(SETTLES_MS))
      .pipe(take(1), takeUntilDestroyed(destroyRef)).subscribe({ complete: () => growth.disconnect() });
  });
}

/** Undefined where the browser knows better, as after a reload. */
function placeOnArrival(router: Router, location: Location): number | undefined {
  const navigation = router.currentNavigation();
  if (navigation?.trigger === 'popstate') return (location.getState() as WithPlace | null)?.scrolledTo;
  return navigation?.previousNavigation ? 0 : undefined;
}
