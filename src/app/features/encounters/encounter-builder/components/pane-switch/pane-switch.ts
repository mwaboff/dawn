import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export type Pane = 'adversaries' | 'environments' | 'fight';

/** Chooses what the list pane shows. It only names a pane: hiding and keeping them is up to the page. */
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

  readonly lists: readonly { pane: Pane; label: string }[] = [
    { pane: 'adversaries', label: 'Adversaries' },
    { pane: 'environments', label: 'Environments' },
  ];
}
