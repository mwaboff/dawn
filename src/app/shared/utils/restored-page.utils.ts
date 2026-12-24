import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, filter, fromEvent, of, repeat, switchMap, tap, timeout, timer } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { ANSWER_TIMEOUT_MS, areQueuesWaiting } from './save-queue';

const ASK_AGAIN_MS = 5_000;

/**
 * Back and Forward can bring a page back from the browser's memory, exactly as it was left and
 * without a navigation, so no guard runs. This asks the server whether the same user is still signed
 * in. If so, the page goes on as it was. If not, it is loaded again.
 *
 * Without an answer the page stays, so that a GM on a bad connection keeps what they typed. The
 * server is then asked again until it answers. Changes wait for that answer before they are saved.
 *
 * Call it once for the whole app, where `inject` works.
 */
export function checkUserOnRestoredPage(): void {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

  const authService = inject(AuthService);
  const userId = () => authService.user()?.id;

  fromEvent<PageTransitionEvent>(window, 'pageshow').pipe(
    // A guest's page has nothing to hide, and is checked by the next navigation.
    filter(event => event.persisted && userId() !== undefined),
    switchMap(() => {
      const leftBy = userId();
      let isAnswered = false;
      setVisible(false);
      areQueuesWaiting.next(true);
      return authService.checkSession().pipe(
        timeout({ first: ANSWER_TIMEOUT_MS, with: () => of(null) }),
        tap(user => {
          const isSameUser = userId() === leftBy;
          // No user in the answer although one is still known: the server was not reached.
          isAnswered = user !== null || !isSameUser;
          if (isSameUser) setVisible(true);
          else loadAgain();
        }),
        // Stops when the user has signed out in the app meanwhile.
        repeat({ delay: () => (isAnswered ? EMPTY : timer(ASK_AGAIN_MS).pipe(filter(() => userId() === leftBy))) }),
        // Not `finalize`: a new check that takes over must not let the queues go.
        tap({ complete: () => areQueuesWaiting.next(false) }),
      );
    }),
    takeUntilDestroyed(),
  ).subscribe();
}

/** Only out of sight: taking the page away would lose the scroll position and the focus. The dark background stays. */
function setVisible(isVisible: boolean): void {
  document.body.style.opacity = isVisible ? '' : '0';
}

function loadAgain(): void {
  // Whoever left this page was asked about unsaved changes then. Nobody else should be.
  window.addEventListener('beforeunload', event => event.stopImmediatePropagation(), { capture: true, once: true });
  location.reload();
}
