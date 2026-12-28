import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { CampaignCountdowns } from '../campaign-countdowns.service';
import { CampaignFights } from '../campaign-fights.service';
import { CampaignLive } from '../campaign-live.service';
import { injectNow, shortTime } from '../data-age';

/** From this age on it is worth a word. The campaign is checked more often than that. */
const OLD_MS = 30_000;

/**
 * How old the campaign on screen is, and a button to check it now. Seen only if that is long ago or checks fail.
 * The button also loads countdowns and fights, which are not checked regularly, so the time doesn't speak for them.
 */
@Component({
  selector: 'app-live-status',
  templateUrl: './live-status.html',
  styleUrl: './live-status.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-quiet]': '!isShown()', '(focusin)': 'hasFocus.set(true)', '(focusout)': 'hasFocus.set(false)' },
})
export class LiveStatus {
  protected readonly live = inject(CampaignLive);
  private readonly countdowns = inject(CampaignCountdowns);
  private readonly fights = inject(CampaignFights);

  private readonly now = injectNow();
  private readonly wasPressed = signal(false);
  protected readonly hasFocus = signal(false);
  /** The button doesn't go from under the focus, once it has done its work. */
  readonly isShown = computed(() => this.live.connection() !== 'live' || this.now() - this.live.lastChecked() > OLD_MS || this.hasFocus());

  /** Changes every second, so it must stay outside the text that is read out. */
  readonly age = computed(() => {
    const age = shortTime(this.now() - this.live.lastChecked());
    return this.live.connection() === 'live' ? `Fear and party: ${age} ago` : `Not updating, ${age} old`;
  });

  readonly announcement = computed(() => {
    if (this.live.checkingNow()) return 'Checking';
    if (this.live.connection() === 'failing') return 'Not updating. Trying again by itself.';
    return this.wasPressed() && this.live.connection() === 'live' ? 'Up to date' : '';
  });

  onCheckNow(): void {
    this.wasPressed.set(true);
    this.live.checkNow();
    this.countdowns.reload();
    this.fights.reload();
  }
}
