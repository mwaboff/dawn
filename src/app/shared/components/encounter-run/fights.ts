import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterRunService } from '../../services/encounter-run.service';
import { ChangeKeeper, UnsavedChanges } from '../../services/unsaved-changes.service';
import { FightState } from './fight-state';

/**
 * The fights opened since the app was loaded. They outlive their view, so what was clicked just
 * before leaving is still saved, and a save that fails then is shown when the fight is opened again.
 */
@Injectable({ providedIn: 'root' })
export class Fights implements ChangeKeeper {
  private readonly runService = inject(EncounterRunService);
  private readonly authService = inject(AuthService);

  private readonly fights = new Map<number, FightState>();
  private userId?: number;

  constructor() {
    inject(UnsavedChanges).watch(this);
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      fromEvent(window, 'beforeunload').pipe(takeUntilDestroyed()).subscribe(event => {
        if (this.all().some(fight => fight.hasUnsavedChanges())) event.preventDefault();
      });
    }

    effect(() => {
      const userId = this.authService.user()?.id;
      if (userId === undefined || userId === this.userId) return;
      // Kept for someone who signs in again after their session ended, not for the next user.
      if (this.userId !== undefined) untracked(() => this.forgetAll());
      this.userId = userId;
    });
  }

  /** Without a signed-in user this is an empty fight, never one that is kept for the user before. */
  get(runId: number): FightState {
    if (!this.authService.user()) return this.newFight(runId);

    const fight = this.fights.get(runId) ?? this.newFight(runId);
    this.fights.set(runId, fight);
    return fight;
  }

  /** What could not be saved in any fight opened since the app was loaded, also one that is not on screen. */
  failedText(): string {
    return this.all().map(fight => fight.failedText()).filter(Boolean).join('; ');
  }

  /**
   * Gives up everything in {@link failedText}. Only for a GM who was asked about those by name:
   * a change that failed without a question is kept until its fight is opened again.
   */
  giveUpFailedChanges(): void {
    this.all().forEach(fight => fight.giveUpFailedChanges());
  }

  readonly about = () => 'fights';

  isSaving(): boolean {
    return this.all().some(fight => fight.isSaving());
  }

  unsavedText(): string {
    return this.all().map(fight => fight.unsavedText()).filter(Boolean).join('; ');
  }

  saveTyped(): void {
    this.all().forEach(fight => fight.saveNotes());
  }

  giveUp(): void {
    this.all().forEach(fight => fight.giveUpEverything());
  }

  private newFight(runId: number): FightState {
    const userId = this.authService.user()?.id;
    return new FightState(runId, this.runService, () => this.authService.user()?.id === userId);
  }

  private forgetAll(): void {
    this.giveUp();
    this.fights.clear();
  }

  private all(): FightState[] {
    return [...this.fights.values()];
  }
}
