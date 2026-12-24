import { ChangeDetectionStrategy, Component, computed, inject, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { DiceRoller } from '../../../../shared/components/dice-roller/dice-roller';
import { SaveProblem } from '../../../../shared/components/save-problem/save-problem';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { CampaignLive, LiveConnection } from '../campaign-live.service';
import { CountdownBar } from '../countdown-bar/countdown-bar';
import { CountdownNews } from '../countdown-bar/components/countdown-news/countdown-news';
import { GmScreenContext } from '../gm-screen-context.service';
import { LiveStatus } from '../live-status/live-status';
import { FearCounterPanel } from '../panels/fear-counter-panel/fear-counter-panel';

/** What the GM reads when the page has stopped updating itself. What they typed stays on screen. */
const STOPPED: Partial<Record<LiveConnection, string>> = {
  signedOut: 'You are signed out, so this page no longer updates. Sign in in another tab, then come back.',
  notGameMaster: 'You are no longer a GM of this campaign, so this page no longer updates.',
  gone: 'This campaign no longer exists, so this page no longer updates.',
};

/**
 * What stays in view above every tab of the GM screen: the campaign, Fear, how current the page is,
 * and the countdowns.
 *
 * The first row has a fixed place for messages. A countdown at zero comes first there, until the GM has
 * seen it. That the page has stopped updating is also said beside Fear, where it is never hidden.
 */
@Component({
  selector: 'app-table-top',
  templateUrl: './table-top.html',
  styleUrl: './table-top.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CountdownBar, CountdownNews, DiceRoller, FearCounterPanel, LiveStatus, SaveProblem],
})
export class TableTop {
  protected readonly dice = inject(DiceRollerService);
  protected readonly campaign = inject(GmScreenContext).campaign;
  private readonly live = inject(CampaignLive);
  private readonly countdowns = inject(CampaignCountdowns);

  /** The GM wants to look up a rule. */
  readonly lookUp = output<void>();

  protected readonly countdownBar = viewChild.required(CountdownBar);

  protected readonly stopped = computed(() =>
    this.countdowns.notices().length > 0 ? undefined : STOPPED[this.live.connection()],
  );

  /** For the rules: a countdown's window would lie over them. */
  makeWay(): void {
    this.countdownBar().makeWay();
  }
}
