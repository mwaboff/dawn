import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

import { COUNTDOWN_PANELS } from '../../../../content/countdowns.content';
import { GmPanelBlocks } from '../../../../components/gm-panel-blocks/gm-panel-blocks';

/**
 * "How countdowns work": the Countdowns rules topic behind a toggle, for the countdown windows.
 *
 * Rules: core rulebook, pp. 162-164.
 */
@Component({
  selector: 'app-countdown-help',
  templateUrl: './countdown-help.html',
  styleUrl: './countdown-help.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GmPanelBlocks],
})
export class CountdownHelp {
  readonly open = signal(false);
  protected readonly blocks = COUNTDOWN_PANELS[0].body.blocks;

  toggle(): void {
    this.open.update(open => !open);
  }
}
