import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SignInReturn } from '../../../core/services/sign-in-return.service';

/** Takes the place of a page that has nothing to show without a user, and brings them back to it. */
@Component({
  selector: 'app-sign-in-prompt',
  imports: [RouterLink],
  templateUrl: './sign-in-prompt.html',
  styleUrl: './sign-in-prompt.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInPrompt {
  protected readonly signInReturn = inject(SignInReturn);

  readonly heading = input.required<string>();
  readonly text = input.required<string>();

  /** For a page that is replaced while in use, and takes the focus with it. */
  readonly headingElement = viewChild.required<ElementRef<HTMLElement>>('headingElement');

  constructor() {
    this.signInReturn.isAsking.set(true);
    inject(DestroyRef).onDestroy(() => this.signInReturn.isAsking.set(false));
  }
}
