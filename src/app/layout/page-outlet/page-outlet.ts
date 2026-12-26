import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, ResolveEnd, Event as RouterEvent, Router, RouterOutlet } from '@angular/router';

import { SignInReturn } from '../../core/services/sign-in-return.service';
import { SignInPrompt } from '../../shared/components/sign-in-prompt/sign-in-prompt';

/**
 * Shows the page, or asks the visitor to sign in if the page needs that. The router keeps the page's
 * address either way, and a page that isn't shown is never built, so it asks the server for nothing.
 */
@Component({
  selector: 'app-page-outlet',
  imports: [RouterOutlet, SignInPrompt],
  template: `
    @if (signInReturn.prompt(); as copy) {
      <app-sign-in-prompt [heading]="copy.heading" [text]="copy.text" [takesFocus]="signInReturn.hasReplacedPage()" />
    } @else {
      <router-outlet />
    }
  `,
  // The page takes the place of this element in the layout.
  styles: ':host { display: contents; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageOutlet {
  protected readonly signInReturn = inject(SignInReturn);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly router = inject(Router);

  /** Whether the prompt is up for a page that the router has yet to reach. */
  private isAhead = false;

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      // The guards know by now whether there is a user. The outlet has to be gone before the router
      // builds the page, but may only come back after it has: a new outlet shows what was there last.
      if (event instanceof ResolveEnd && this.signInReturn.needsSignIn(event.state)) {
        this.isAhead = true;
        this.signInReturn.askFor(event.state);
        this.changeDetector.detectChanges();
      } else if (event instanceof NavigationEnd || (this.isAhead && isGivenUp(event))) {
        // Given up, for example because the page's code didn't load: the router stays where it was.
        this.isAhead = false;
        this.signInReturn.askFor(this.router.routerState.snapshot);
      }
    });
  }
}

function isGivenUp(event: RouterEvent): boolean {
  return event instanceof NavigationError || event instanceof NavigationCancel;
}
