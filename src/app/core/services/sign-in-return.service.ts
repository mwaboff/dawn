import { Injectable, computed, inject, signal } from '@angular/core';
import { Params, Router } from '@angular/router';

import { safeReturnPath } from '../../shared/utils/return-path.utils';

const KEPT_KEY = 'sign-in-return';

/**
 * Brings visitors back to the page that asked them to sign in. The address travels as `returnTo` in the
 * address of the sign-in pages, so that it survives a reload.
 */
@Injectable({ providedIn: 'root' })
export class SignInReturn {
  private readonly router = inject(Router);

  /**
   * Whether the page on screen asks the visitor to sign in. Links to the sign-in page then replace it in
   * the history, or it would be there twice once the visitor is back.
   */
  readonly isAsking = signal(false);

  /** For every link to the sign-in page: the page on screen, if it is the one that asks. */
  readonly queryParams = computed<Params | null>(() => {
    // `router.url` is no signal, and the address can change while the page stays.
    this.router.lastSuccessfulNavigation();
    return this.isAsking() ? { returnTo: this.router.url } : null;
  });

  /** Leaves a sign-in page. It is replaced, so that Back doesn't ask somebody signed in to sign in. */
  leave(returnTo: string | null, needsUsername = false): Promise<boolean> {
    const path = safeReturnPath(returnTo);
    return needsUsername
      ? this.router.navigate(['/choose-username'], { queryParams: { returnTo: path }, replaceUrl: true })
      : this.router.navigateByUrl(path ?? '/', { replaceUrl: true });
  }

  /**
   * Keeps the address while Google has the visitor, because it doesn't come back with them. Sign-in
   * opens in a new window, which starts with a copy of this storage.
   */
  keep(returnTo: string | null): void {
    const path = safeReturnPath(returnTo);
    try {
      if (path) sessionStorage.setItem(KEPT_KEY, path);
      else sessionStorage.removeItem(KEPT_KEY);
    } catch {
      // Without storage, signing in still works and ends on the home page.
    }
  }

  takeKept(): string | null {
    try {
      const path = sessionStorage.getItem(KEPT_KEY);
      sessionStorage.removeItem(KEPT_KEY);
      return safeReturnPath(path);
    } catch {
      return null;
    }
  }
}
