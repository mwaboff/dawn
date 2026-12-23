import { ChangeDetectionStrategy, Component, effect, input, linkedSignal } from '@angular/core';
import { TrackChange } from '../../models/card-action.model';

/** Long enough to look up from the card and read two lines. */
export const SHOWN_MS = 5000;

/**
 * Tells the player what a press changed on Hope, Stress, Hit Points or Armor. Those tracks are at
 * the top of the sheet, far from the cards, so without this a press looks like it did nothing.
 */
@Component({
  selector: 'app-change-notice',
  templateUrl: './change-notice.html',
  styleUrl: './change-notice.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status' },
})
export class ChangeNotice {
  /** What the last press changed. Each new list is shown for a few seconds. */
  readonly changes = input.required<readonly TrackChange[]>();

  protected readonly shown = linkedSignal(() => this.changes());

  constructor() {
    effect(onCleanup => {
      if (this.changes().length === 0) return;
      const timer = setTimeout(() => this.shown.set([]), SHOWN_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
