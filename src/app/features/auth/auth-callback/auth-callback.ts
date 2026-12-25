import { Component, ChangeDetectionStrategy, inject, afterNextRender } from '@angular/core';
import { Router } from '@angular/router';
import { SignInReturn } from '../../../core/services/sign-in-return.service';

@Component({
  selector: 'app-auth-callback',
  template: `<p class="callback-message">Completing sign-in...</p>`,
  styles: `.callback-message { text-align: center; padding: 2rem; color: #f5e6d3; font-family: 'Lora', serif; }`,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AuthCallback {
  private readonly router = inject(Router);
  private readonly signInReturn = inject(SignInReturn);

  constructor() {
    afterNextRender(() => {
      const params = new URLSearchParams(window.location.search);
      const data = {
        type: 'oauth-callback',
        params: {
          needsUsername: params.get('needsUsername'),
          error: params.get('error')
        }
      };

      if (window.opener) {
        window.opener.postMessage(data, window.location.origin);
        window.close();
      } else {
        const returnTo = this.signInReturn.takeKept();
        if (data.params.error) {
          this.router.navigate(['/auth'], { queryParams: { error: data.params.error, returnTo } });
        } else {
          this.signInReturn.leave(returnTo, data.params.needsUsername === 'true');
        }
      }
    });
  }
}
