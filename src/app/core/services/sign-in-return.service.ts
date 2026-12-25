import { Injectable, computed, inject, signal } from '@angular/core';
import { ActivatedRouteSnapshot, Params, Router, RouterStateSnapshot } from '@angular/router';

import { safeReturnPath } from '../../shared/utils/return-path.utils';
import { SignInCopy } from '../models/sign-in-copy.model';
import { AuthService } from './auth.service';

const KEPT_KEY = 'sign-in-return';

/** In the state of the history entry that a visitor comes back to, so that a reload doesn't lose it. */
interface ReturnState {
  isBackFromSignIn?: boolean;
}

export function isBackFromSignIn(state: unknown): boolean {
  return (state as ReturnState | null)?.isBackFromSignIn === true;
}

/**
 * Asks visitors to sign in where a page needs it, and brings them back to that page. The address travels
 * as `returnTo` in the address of the sign-in pages, so that it survives a reload.
 */
@Injectable({ providedIn: 'root' })
export class SignInReturn {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  /** What is asked in place of the page. */
  readonly prompt = signal<SignInCopy | null>(null);
  /** Whether the prompt took the place of a page in use, and the focus with it. */
  readonly hasReplacedPage = signal(false);
  /** Links to the sign-in page then replace the page in the history, or it would be there twice. */
  readonly isAsking = computed(() => this.prompt() !== null);

  /** For every link to the sign-in page: the page on screen, if it is the one that asks. */
  readonly queryParams = computed<Params | null>(() => {
    // `router.url` is no signal, and the address can change while the page stays.
    this.router.lastSuccessfulNavigation();
    return this.isAsking() ? { returnTo: this.router.url } : null;
  });

  needsSignIn(page: RouterStateSnapshot): boolean {
    return this.authService.isSignedOut() && copyOf(page) !== null;
  }

  /** Asks if the page needs a user and there is none, and stops asking otherwise. */
  askFor(page: RouterStateSnapshot): void {
    this.hasReplacedPage.set(false);
    this.prompt.set(this.needsSignIn(page) ? copyOf(page) : null);
  }

  /** The server doesn't know the user anymore. The open page makes way for the prompt, if it has one. */
  onSessionEnded(): void {
    const copy = copyOf(this.router.routerState.snapshot);
    if (!copy) return;
    this.authService.clearUser();
    this.hasReplacedPage.set(true);
    this.prompt.set(copy);
  }

  /** The same, for a request of any page. Pages that may hold unsaved work are left alone. */
  onRequestRefused(): void {
    if (copyOf(this.router.routerState.snapshot)?.isForOpenPage) this.onSessionEnded();
  }

  /** Leaves a sign-in page. It is replaced, so that Back doesn't ask somebody signed in to sign in. */
  leave(returnTo: string | null, needsUsername = false): Promise<boolean> {
    const path = safeReturnPath(returnTo);
    const state: ReturnState = { isBackFromSignIn: true };
    return needsUsername
      ? this.router.navigate(['/choose-username'], { queryParams: { returnTo: path }, replaceUrl: true })
      : this.router.navigateByUrl(path ?? '/', { replaceUrl: true, state });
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

/** The copy of the innermost route that has one. */
function copyOf(page: RouterStateSnapshot): SignInCopy | null {
  let copy: SignInCopy | null = null;
  for (let route: ActivatedRouteSnapshot | null = page.root; route; route = route.firstChild) {
    copy = (route.data['signIn'] as SignInCopy | undefined) ?? copy;
  }
  return copy;
}
