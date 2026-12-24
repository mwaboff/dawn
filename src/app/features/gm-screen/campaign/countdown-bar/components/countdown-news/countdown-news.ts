import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, output } from '@angular/core';

import { CampaignCountdowns } from '../../../campaign-countdowns.service';

/** Says that a countdown reached zero, wherever the GM is looking, until they have seen it. */
@Component({
  selector: 'app-countdown-news',
  templateUrl: './countdown-news.html',
  styleUrl: './countdown-news.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CountdownNews {
  private readonly tracker = inject(CampaignCountdowns);

  /** The GM has seen the last one, which was about this countdown. */
  readonly lastSeen = output<number>();

  readonly latest = computed(() => this.tracker.notices().at(0));
  /** A long text is cut off until the GM presses it. */
  readonly isExpanded = linkedSignal({ source: this.latest, computation: () => false });
  readonly others = computed(() => this.tracker.notices().length - 1);

  onSeen(id: number): void {
    this.tracker.dismissNotice(id);
    if (!this.latest()) this.lastSeen.emit(id);
  }
}
