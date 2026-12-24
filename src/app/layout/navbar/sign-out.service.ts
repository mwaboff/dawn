import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, firstValueFrom, map, race } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { UnsavedChanges } from '../../shared/services/unsaved-changes.service';

type Answer = 'saved' | 'leave' | 'stay';

/** Signs the user out, but only once everything they changed is saved, or they have said that it may be lost. */
@Injectable()
export class SignOut {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly unsavedChanges = inject(UnsavedChanges);

  readonly isUnderway = signal(false);
  /** What the user would lose, while they are asked about it. */
  readonly unsavedText = signal('');
  private readonly answers = new Subject<Answer>();

  /** Lets everything be saved that is still waiting. The page stays as it is. */
  async saveChanges(): Promise<void> {
    this.isUnderway.set(true);
    this.unsavedChanges.startOver();
    await this.unsavedChanges.saveAll();
  }

  async finish(): Promise<void> {
    try {
      if (await this.mayEnd()) await this.endSession();
    } finally {
      // Also when the start page can't be loaded, or the user could never try again.
      this.isUnderway.set(false);
    }
  }

  answer(leave: boolean): void {
    this.answers.next(leave ? 'leave' : 'stay');
  }

  /** Leaves the page first: it may have a question of its own, and "Stay" needs a session to save with. */
  private async mayEnd(): Promise<boolean> {
    const answer = await this.askIfUnsaved();
    if (answer === 'stay' || !(await this.leavePage())) return false;
    if (answer === 'leave') return true;

    // The page could be used until it was gone.
    await this.unsavedChanges.saveAll();
    return (await this.askIfUnsaved()) !== 'stay';
  }

  private async askIfUnsaved(): Promise<Answer> {
    const text = this.unsavedChanges.text();
    if (!text) return 'saved';

    this.unsavedText.set(text);
    const saved$ = this.unsavedChanges.when(() => !this.unsavedChanges.text()).pipe(map((): Answer => 'saved'));
    const answer = await firstValueFrom(race(this.answers, saved$));
    this.unsavedText.set('');
    if (answer === 'leave') this.unsavedChanges.giveUp();
    return answer;
  }

  /** @returns false if the page is still there because the user chose to stay. */
  private leavePage(): Promise<boolean> {
    // Without a username every address leads to the page for choosing one, which has nothing to ask.
    if (this.authService.needsUsername()) return Promise.resolve(true);
    // 'reload' because the router also answers false when it is asked for the page already shown.
    return this.router.navigate(['/'], { onSameUrlNavigation: 'reload' })
      // A start page that can't be loaded is no reason to stay signed in.
      .catch(() => true);
  }

  private async endSession(): Promise<void> {
    try {
      await firstValueFrom(this.authService.logout(), { defaultValue: undefined });
    } catch (error) {
      console.error('Logout failed:', error);
    }
    await this.router.navigate(['/']);
  }
}
