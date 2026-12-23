import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterRunService } from '../../services/encounter-run.service';
import { FightState } from './fight-state';

/**
 * The fights opened since the app was loaded. They outlive their view, so what was clicked just
 * before leaving is still saved, and a save that fails then is shown when the fight is opened again.
 */
@Injectable({ providedIn: 'root' })
export class Fights {
  private readonly runService = inject(EncounterRunService);
  private readonly authService = inject(AuthService);

  private readonly fights = new Map<number, FightState>();
  private userId?: number;

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      fromEvent(window, 'beforeunload').pipe(takeUntilDestroyed()).subscribe(event => {
        if (this.all().some(fight => fight.hasUnsavedChanges())) event.preventDefault();
      });
    }

    effect(() => {
      const userId = this.authService.user()?.id;
      if (userId === undefined || userId === this.userId) return;
      // Kept for someone who signs in again after their session ended, not for the next user.
      if (this.userId !== undefined) untracked(() => this.fights.forEach((_, runId) => this.forget(runId)));
      this.userId = userId;
    });
  }

  get(runId: number): FightState {
    const fight = this.fights.get(runId) ?? new FightState(runId, this.runService);
    this.fights.set(runId, fight);
    return fight;
  }

  /** Adds a fight that was just started, without loading it again. */
  add(run: EncounterRunResponse): void {
    this.fights.set(run.id, new FightState(run.id, this.runService, run));
  }

  /** For a fight that no longer exists: nothing of it can still be saved. */
  forget(runId: number): void {
    this.fights.get(runId)?.giveUpEverything();
    this.fights.delete(runId);
  }

  /** What could not be saved in any fight opened since the app was loaded, also one that is not on screen. */
  failedNames(): string[] {
    return this.all().flatMap(fight => fight.failedNames());
  }

  /**
   * Gives up everything in {@link failedNames}. Only for a GM who was asked about those by name:
   * a change that failed without a question is kept until its fight is opened again.
   */
  giveUpFailedChanges(): void {
    this.all().forEach(fight => fight.giveUpFailedChanges());
  }

  private all(): FightState[] {
    return [...this.fights.values()];
  }
}
