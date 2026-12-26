import { Component, ChangeDetectionStrategy, signal, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SignInReturn } from '../../core/services/sign-in-return.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-auth',
  templateUrl: './auth.html',
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Auth {
  private readonly authService = inject(AuthService);
  private readonly signInReturn = inject(SignInReturn);
  private readonly route = inject(ActivatedRoute);
  private readonly returnTo = this.route.snapshot.queryParamMap.get('returnTo');

  readonly authError = signal<string | null>(null);
  readonly isLoading = signal(false);
  readonly isDev = !environment.production;
  readonly devEmail = signal('test@example.com');

  constructor() {
    const errorParam = this.route.snapshot.queryParamMap.get('error');
    if (errorParam) {
      this.authError.set('Sign-in failed. Please try again.');
    }
    // Signed in meanwhile in another tab: there is nothing left to do here.
    if (this.returnTo && this.authService.isLoggedIn()) this.signInReturn.leave(this.returnTo);
  }

  onGoogleLogin(): void {
    this.isLoading.set(true);
    this.authError.set(null);

    this.signInReturn.keep(this.returnTo);
    // By then the new window has its own copy, and this one would only grow old.
    this.authService.loginWithGoogle().finally(() => this.signInReturn.keep(null)).then(params => {
      if (params.error) {
        this.authError.set('Sign-in failed. Please try again.');
        this.isLoading.set(false);
        return;
      }

      this.authService.checkSession().subscribe(user => {
        this.isLoading.set(false);
        this.signInReturn.leave(this.returnTo, user?.usernameChosen === false);
      });
    }).catch(() => {
      this.isLoading.set(false);
    });
  }

  onDevLogin(): void {
    this.isLoading.set(true);
    this.authError.set(null);

    this.authService.devLogin({ email: this.devEmail() }).subscribe({
      next: (user) => {
        this.isLoading.set(false);
        this.signInReturn.leave(this.returnTo, !user.usernameChosen);
      },
      error: () => {
        this.isLoading.set(false);
        this.authError.set('Dev login failed.');
      }
    });
  }
}
