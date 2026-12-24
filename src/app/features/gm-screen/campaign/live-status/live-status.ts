import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';

import { CampaignCountdowns } from '../campaign-countdowns.service';
import { CampaignFights } from '../campaign-fights.service';
import { CampaignLive } from '../campaign-live.service';

/**
 * How old the campaign on screen is, and a button to check it now. The button also loads countdowns and
 * fights, which are not checked regularly, so the time doesn't speak for them.
 */
@Component({
  selector: 'app-live-status',
  templateUrl: './live-status.html',
  styleUrl: './live-status.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveStatus {
  protected readonly live = inject(CampaignLive);
  private readonly countdowns = inject(CampaignCountdowns);
  private readonly fights = inject(CampaignFights);

  private readonly now = signal(Date.now());
  private readonly wasPressed = signal(false);

  /** Counts every second, so it must stay outside the text that is read out. */
  readonly age = computed(() => {
    const age = shortTime(this.now() - this.live.lastChecked());
    return this.live.connection() === 'live' ? `Fear and party: ${age} ago` : `Not updating, ${age} old`;
  });

  readonly announcement = computed(() => {
    if (this.live.checkingNow()) return 'Checking';
    if (this.live.connection() === 'failing') return 'Not updating. Trying again by itself.';
    return this.wasPressed() && this.live.connection() === 'live' ? 'Up to date' : '';
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  onCheckNow(): void {
    this.wasPressed.set(true);
    this.live.checkNow();
    this.countdowns.reload();
    this.fights.reload();
  }
}

function shortTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1_000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`;
}
