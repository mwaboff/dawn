import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import { leftLabel } from '../battle-point-meter/battle-point-meter';

export type Pane = 'adversaries' | 'environments' | 'fight';

/**
 * Chooses what the list pane shows. On a phone there is one pane, so there it also offers the fight,
 * with the points that are left. It only names a pane: hiding and keeping them is up to the page.
 */
@Component({
  selector: 'app-pane-switch',
  templateUrl: './pane-switch.html',
  styleUrl: './pane-switch.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneSwitch {
  readonly pane = model.required<Pane>();
  /** The list on screen beside the fight, where there is room for both. */
  readonly list = input.required<Pane>();
  readonly pointsLeft = input.required<number>();

  readonly lists: readonly { pane: Pane; label: string }[] = [
    { pane: 'adversaries', label: 'Adversaries' },
    { pane: 'environments', label: 'Environments' },
  ];
  readonly left = computed(() => leftLabel(this.pointsLeft()));
}
