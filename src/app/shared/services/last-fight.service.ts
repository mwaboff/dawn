import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';

import { AuthService } from '../../core/services/auth.service';

/** Remembers on this device which fight a user last opened on a campaign's GM screen. */
@Injectable({ providedIn: 'root' })
export class LastFight {
  private readonly authService = inject(AuthService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private asked = false;

  /** For a fight that was just started elsewhere: the GM screen opens on it, with its fight tab in front. */
  showOnArrival(campaignId: number, runId: number): void {
    this.remember(campaignId, runId);
    this.asked = true;
  }

  /** Whether that was asked for. Says so once. */
  takeShowRequest(): boolean {
    const asked = this.asked;
    this.asked = false;
    return asked;
  }

  read(campaignId: number): number | null {
    const key = this.key(campaignId);
    if (!key) return null;
    try {
      return Number(localStorage.getItem(key)) || null;
    } catch {
      return null;
    }
  }

  remember(campaignId: number, runId: number): void {
    const key = this.key(campaignId);
    if (!key) return;
    try {
      localStorage.setItem(key, String(runId));
    } catch {
      /* Storage is full or blocked. The GM screen then opens the newest fight. */
    }
  }

  private key(campaignId: number): string | null {
    const userId = this.authService.user()?.id;
    return this.isBrowser && userId !== undefined ? `oh-sheet:last-fight:${userId}:${campaignId}` : null;
  }
}
