import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { DiceRoller } from '../../../../shared/components/dice-roller/dice-roller';
import { SaveProblem } from '../../../../shared/components/save-problem/save-problem';
import { ScreenLayout } from '../../../../shared/services/screen-layout.service';
import { focusAfterRender } from '../../../../shared/utils/focus.utils';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { CampaignLive, LiveConnection } from '../campaign-live.service';
import { CountdownBar } from '../countdown-bar/countdown-bar';
import { CountdownNews } from '../countdown-bar/components/countdown-news/countdown-news';
import { GmScreenContext } from '../gm-screen-context.service';
import { LiveStatus } from '../live-status/live-status';
import { FearCounterPanel } from '../panels/fear-counter-panel/fear-counter-panel';
import { StageTabId } from '../table-stage/stage-tab.model';
import { ReorderIcon } from '../table-stage/stage-tabs/reorder-icon';

/** Where the countdowns stand under Fear, as in `table-top.css`. */
const BAR_UNDER_FEAR = '(max-width: 1279px)';

/** What the GM reads when the page has stopped updating itself. What they typed stays on screen. */
const STOPPED: Partial<Record<LiveConnection, string>> = {
  signedOut: 'You are signed out, so this page no longer updates. Sign in in another tab, then come back.',
  notGameMaster: 'You are no longer a GM of this campaign, so this page no longer updates.',
  gone: 'This campaign no longer exists, so this page no longer updates.',
};

/** The same in the two lines that a phone has room for, so that its row keeps its height. */
const STOPPED_ON_PHONE: Partial<Record<LiveConnection, string>> = {
  failing: 'Not updating. Trying again.',
  signedOut: 'Signed out. Sign in in another tab.',
  notGameMaster: 'No longer a GM here. Not updating.',
  gone: 'Campaign gone. Not updating.',
};

/**
 * What stays in view above every tab of the GM screen: the campaign, Fear, how current the page is,
 * and the countdowns.
 *
 * The first row has a fixed place for messages. A countdown at zero comes first there, until the GM has
 * seen it. That the page has stopped updating is also said beside Fear, where it is never hidden.
 *
 * On a phone only the name and Fear stay. The countdowns are a tab, shown in the place of the stage, and
 * messages take the place of the name, so that nothing moves. "‹" stays in every state: the menu is not there.
 */
@Component({
  selector: 'app-table-top',
  templateUrl: './table-top.html',
  styleUrl: './table-top.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CountdownBar, CountdownNews, DiceRoller, FearCounterPanel, LiveStatus, ReorderIcon, SaveProblem],
  host: { '[class.is-phone]': 'isPhone()', '[class.is-on-rules]': "openTab() === 'rules'" },
})
export class TableTop {
  protected readonly dice = inject(DiceRollerService);
  protected readonly campaign = inject(GmScreenContext).campaign;
  private readonly live = inject(CampaignLive);
  private readonly countdowns = inject(CampaignCountdowns);
  private readonly screen = inject(ScreenLayout);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly injector = inject(Injector);
  protected readonly layout = this.screen.kind;
  protected readonly isPhone = this.screen.isPhone;

  /** The open tab of the stage, which on a phone can be the countdowns. */
  readonly openTab = input.required<StageTabId>();
  /** What is open below covers a phone's name and Fear. */
  readonly isCovered = input(false);
  /** False while the tabs are being reordered. */
  readonly canReorder = input(true);

  /** The GM wants to look up a rule. */
  readonly lookUp = output<void>();
  /** The GM wants to put a phone's tabs in another order. */
  readonly reorder = output<void>();

  protected readonly countdownBar = viewChild.required(CountdownBar);
  private readonly reorderButton = viewChild<ElementRef<HTMLButtonElement>>('reorderButton');

  protected readonly hasNews = computed(() => this.countdowns.notices().length > 0);
  /** A desktop says beside Fear that it is trying again. A phone has no room there, so it says it here. */
  protected readonly stopped = computed(() => {
    if (this.hasNews()) return undefined;
    return (this.isPhone() ? STOPPED_ON_PHONE : STOPPED)[this.live.connection()];
  });
  protected readonly isListClosed = computed(() => this.isPhone() && this.openTab() !== 'countdowns');

  focusReorder(): void {
    focusAfterRender(() => this.reorderButton(), this.injector);
  }

  /**
   * The dice tray would lie over a countdown's window on the Rules tab, where it is on the right, and where
   * the countdowns stand under Fear, on the left.
   */
  protected onWindowOpened(): void {
    if (this.openTab() === 'rules' || this.breakpoints.isMatched(BAR_UNDER_FEAR)) this.dice.close();
  }

  /** For the rules: a countdown's window would lie over them. */
  makeWay(): void {
    this.countdownBar().makeWay();
  }

  /** The keyboard goes on from the countdown that the message was about, or from the row it was in. */
  protected onNewsSeen(id: number): void {
    if (this.isListClosed()) this.focusReorder();
    else this.countdownBar().focusCountdown(id);
  }
}
