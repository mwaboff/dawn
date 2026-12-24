import { Observable, filter, fromEvent, map } from 'rxjs';

const LAST_LOGIN_KEY = 'last-login';

/**
 * Notes on the device who signed in last, for the other tabs: they share the login. Signing out doesn't
 * remove it, so that they notice when the next login is somebody else's, and nothing happens when it is
 * the same user's.
 */
export function rememberLogin(userId: number): void {
  try {
    localStorage.setItem(LAST_LOGIN_KEY, String(userId));
  } catch {
    // Without storage the other tabs notice at their next navigation.
  }
}

/** The user who signed in in another tab, each time that is somebody else than before. */
export function loginInOtherTab(): Observable<number> {
  return fromEvent<StorageEvent>(window, 'storage').pipe(
    filter(event => event.key === LAST_LOGIN_KEY && event.newValue !== null),
    map(event => Number(event.newValue)),
  );
}
