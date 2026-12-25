import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, merge } from 'rxjs';

/**
 * Calls back when the user comes back to the page, from another tab or another window. Browsers
 * report that as visibility, as focus or as both; each return counts once.
 *
 * Call it where `inject` works. It stops with the component or service that called it.
 */
export function onPageReturn(callback: () => void): void {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

  let isAway = document.hidden;

  merge(
    fromEvent(document, 'visibilitychange'),
    fromEvent(window, 'blur'),
    fromEvent(window, 'focus'),
  ).pipe(takeUntilDestroyed()).subscribe(({ type }) => {
    if (document.hidden || type === 'blur') {
      isAway = true;
    } else if (isAway) {
      isAway = false;
      callback();
    }
  });
}
