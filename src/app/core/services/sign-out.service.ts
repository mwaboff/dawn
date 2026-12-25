import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, Subject, firstValueFrom, map, merge, timeout } from 'rxjs';

import { UnsavedChanges, losingChangesText } from '../../shared/services/unsaved-changes.service';
import { AuthService } from './auth.service';

/** How long the server has for signing out, and the start page for appearing. */
const PATIENCE_MS = 5_000;

interface Question {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
}

const STILL_SIGNED_IN: Question = {
  title: 'You are still signed in',
  message: 'The server could not sign you out. Your changes are still here. Check your connection, then try again.',
  confirmLabel: 'Try again',
};

/**
 * Signs the user out, but only once everything they changed is saved, or they have said that it may be
 * lost. The page stays until the server has ended the session, so that nothing is gone if it can't.
 */
@Injectable({ providedIn: 'root' })
export class SignOut {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly unsavedChanges = inject(UnsavedChanges);

  /** Until this is over, the page can't be used, and no page asks anything itself. */
  readonly isUnderway = signal(false);
  readonly question = signal<Question | null>(null);
  /**
   * From then on nothing can be saved, so there is no reason left to stay on the page. It is hidden,
   * because without a user it would say that access is denied.
   */
  readonly isSignedOut = signal(false);
  private readonly answers = new Subject<boolean>();

  async start(): Promise<void> {
    if (this.isUnderway()) return;
    this.isUnderway.set(true);
    try {
      await this.unsavedChanges.saveAll();
      if (await this.mayLoseChanges() && await this.endSession()) await this.leavePage();
    } finally {
      this.isSignedOut.set(false);
      this.isUnderway.set(false);
    }
  }

  answer(yes: boolean): void {
    this.answers.next(yes);
  }

  private async mayLoseChanges(): Promise<boolean> {
    const text = this.unsavedChanges.text();
    if (!text) return true;
    const saved$ = this.unsavedChanges.when(() => !this.unsavedChanges.text()).pipe(map(() => true));
    return this.ask({ title: 'Sign out without saving?', message: losingChangesText(text), confirmLabel: 'Sign out' }, saved$);
  }

  private async endSession(): Promise<boolean> {
    do {
      try {
        await firstValueFrom(this.authService.logout().pipe(timeout(PATIENCE_MS)), { defaultValue: undefined });
        this.isSignedOut.set(true);
        this.unsavedChanges.giveUp();
        return true;
      } catch (error) {
        console.error('Logout failed:', error);
      }
    } while (await this.ask(STILL_SIGNED_IN));
    return false;
  }

  private async leavePage(): Promise<void> {
    const left = this.router.navigate(['/'], { onSameUrlNavigation: 'reload' });
    const tooLate = new Promise((_, reject) => setTimeout(reject, PATIENCE_MS));
    // What is on screen belongs to the user who has just signed out, so it must go in any case.
    await Promise.race([left, tooLate]).catch(() => location.assign('/'));
  }

  private async ask(question: Question, answered$?: Observable<boolean>): Promise<boolean> {
    this.question.set(question);
    const yes = await firstValueFrom(answered$ ? merge(this.answers, answered$) : this.answers);
    this.question.set(null);
    return yes;
  }
}
