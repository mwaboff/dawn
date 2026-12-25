import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, filter, fromEvent, merge, of, repeat, switchMap, tap, timeout, timer } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { loginInOtherTab } from '../../core/services/last-login';
import { safeReturnPath } from './return-path.utils';
import { ANSWER_TIMEOUT_MS, areQueuesWaiting } from './save-queue';

const ASK_AGAIN_MS = 5_000;

/**
 * Who is signed in can change without a navigation, so no guard runs: Back and Forward can bring a page
 * back from the browser's memory, exactly as it was left, and somebody else can sign in in another tab.
 * This asks the server whether the same user is still signed in. If so, the page goes on as it was. If
 * not, it is loaded again.
 *
 * Without an answer the page stays, so that a GM on a bad connection keeps what they typed. The
 * server is then asked again until it answers. Changes wait for that answer before they are saved.
 *
 * Call it once for the whole app, where `inject` works.
 */
export function watchSignedInUser(): void {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

  const authService = inject(AuthService);
  const userId = () => authService.user()?.id;
  let isLoadingAgain = false;

  // Nobody is asked about unsaved changes then: they belong to the user before, and can't be saved
  // anymore. Listens from the start, because the browser calls these listeners in the order they were added.
  fromEvent(window, 'beforeunload', { capture: true }).pipe(filter(() => isLoadingAgain), takeUntilDestroyed())
    .subscribe(event => event.stopImmediatePropagation());

  merge(
    fromEvent<PageTransitionEvent>(window, 'pageshow').pipe(filter(event => event.persisted)),
    loginInOtherTab().pipe(filter(id => id !== userId())),
  ).pipe(
    // A guest's page has nothing to hide, and is checked by the next navigation.
    filter(() => userId() !== undefined),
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
          isLoadingAgain = !isSameUser;
          if (isSameUser) setVisible(true);
          // The sign-in page has nothing to show again to somebody who is signed in.
          else if (location.pathname === '/auth') location.assign(safeReturnPath(new URLSearchParams(location.search).get('returnTo')) ?? '/');
          else location.reload();
        }),
        // Stops when the user has signed out in the app meanwhile.
        repeat({ delay: () => (isAnswered ? EMPTY : timer(ASK_AGAIN_MS).pipe(filter(() => userId() === leftBy))) }),
        // Not `finalize`: a new check that takes over must not let the queues go.
        // A page that is about to go keeps them, or a last click would be sent for the new user.
        tap({ complete: () => areQueuesWaiting.next(isLoadingAgain) }),
      );
    }),
    takeUntilDestroyed(),
  ).subscribe();
}

/** Only out of sight: taking the page away would lose the scroll position and the focus. The dark background stays. */
function setVisible(isVisible: boolean): void {
  document.body.style.opacity = isVisible ? '' : '0';
}
