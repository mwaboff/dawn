import { Component, ChangeDetectionStrategy, DestroyRef, OnInit, inject, input, signal, computed, effect } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, of } from 'rxjs';
import { CampaignService } from '../../../shared/services/campaign.service';
import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { GmPanelGrid } from '../components/gm-panel-grid/gm-panel-grid';
import { STATIC_GM_PANELS } from '../content/panel-registry';
import { CAMPAIGN_GM_PANELS } from './campaign-panels';
import { DiceRoller } from '../../../shared/components/dice-roller/dice-roller';
import { GmScreenContext } from './gm-screen-context.service';
import { GmNotes } from './gm-notes.service';
import { CampaignCountdowns } from './campaign-countdowns.service';
import { CampaignLive, GM_SCREEN_EXPAND, LiveConnection } from './campaign-live.service';
import { PartySheets } from './party-sheets.service';
import { SaveProblem } from '../../../shared/components/save-problem/save-problem';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { losingChangesText } from '../../../shared/components/encounter-run/fight-state';
import { Fights } from '../../../shared/components/encounter-run/fights';
import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { FearCounterPanel } from './panels/fear-counter-panel/fear-counter-panel';
import { isCampaignGameMaster } from '../../../shared/utils/campaign-access.utils';

/** Unsaved notes normally stay on the device. This is for when it couldn't keep them. */
const NOTES_WARNING = 'Your last notes are not saved yet, and this device could not keep a copy. They could be lost.';

/** What the GM reads when the page has stopped updating itself. What they typed stays on screen. */
const STOPPED: Partial<Record<LiveConnection, string>> = {
  signedOut: 'You are signed out, so this page no longer updates. Sign in in another tab, then come back.',
  notGameMaster: 'You are no longer a GM of this campaign, so this page no longer updates.',
  gone: 'This campaign no longer exists, so this page no longer updates.',
};

@Component({
  selector: 'app-campaign-gm-screen',
  templateUrl: './campaign-gm-screen.html',
  styleUrl: './campaign-gm-screen.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, GmPanelGrid, FearCounterPanel, DiceRoller, ConfirmDialog, SaveProblem],
  host: { class: 'gm-screen-shell', '(window:beforeunload)': 'onBeforeUnload($event)' },
  // Component-scoped so each campaign page gets its own context; the public
  // /gm-screen page never provides these tokens at all.
  providers: [GmScreenContext, GmNotes, CampaignCountdowns, PartySheets, CampaignLive],
})
export class CampaignGmScreen implements OnInit, HoldsChanges {
  private readonly campaignService = inject(CampaignService);
  private readonly authService = inject(AuthService);
  private readonly gmScreenContext = inject(GmScreenContext);
  private readonly gmNotes = inject(GmNotes);
  private readonly fights = inject(Fights);
  private readonly live = inject(CampaignLive);
  private readonly destroyRef = inject(DestroyRef);

  /** One screen shows one campaign: {@link CampaignGmScreenPage} builds another one for another id. */
  readonly id = input.required<number>();

  readonly campaign = signal<CampaignResponse | null>(null);
  readonly loading = signal(true);
  readonly errorStatus = signal<number | null>(null);
  /** Set while the GM is asked whether to leave without saving. */
  readonly answerLeaving = signal<((leave: boolean) => void) | null>(null);

  readonly canManage = computed(() =>
    isCampaignGameMaster(this.campaign(), this.authService.user()?.id) || this.authService.isAdmin(),
  );

  protected readonly stopped = computed(() => STOPPED[this.live.connection()]);

  protected readonly panels = computed(() => [...CAMPAIGN_GM_PANELS, ...STATIC_GM_PANELS]);

  constructor() {
    effect(() => {
      // Nothing is left to lose, so go where the GM was heading.
      if (this.answerLeaving() && !this.leavingWarning()) this.onLeavingAnswered(true);
    });
  }

  ngOnInit(): void {
    const id = this.id();
    if (!id) {
      this.errorStatus.set(404);
      this.loading.set(false);
      return;
    }
    this.loadCampaign(id);
  }

  /**
   * What the GM would lose by leaving now, in one text so that they are asked only once. Empty if nothing.
   *
   * A method, because a `computed` wouldn't notice a fight that is opened later.
   */
  leavingWarning(): string {
    const failed = this.fights.failedText();
    return [
      this.gmNotes.wouldBeLost() ? NOTES_WARNING : '',
      failed ? losingChangesText(failed) : '',
    ].filter(Boolean).join(' ');
  }

  /**
   * After signing out, notes and fights are kept for when the GM signs in again, and there is
   * nothing here to stay for.
   */
  canLeave(): boolean | Promise<boolean> {
    this.onLeavingAnswered(false);
    if (!this.authService.user() || !this.leavingWarning()) return true;
    return new Promise(resolve => this.answerLeaving.set(resolve));
  }

  onLeavingAnswered(leave: boolean): void {
    if (leave) this.fights.giveUpFailedChanges();
    this.answerLeaving()?.(leave);
    this.answerLeaving.set(null);
  }

  /** Fear can still be waiting for a check, and closing the page would drop it. After a link it is still sent. */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.leavingWarning() || this.gmScreenContext.fearSaving()) event.preventDefault();
  }

  private loadCampaign(id: number): void {
    this.campaignService
      .getCampaign(id, GM_SCREEN_EXPAND)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError((err: HttpErrorResponse) => {
          this.errorStatus.set(err.status);
          this.loading.set(false);
          return of(null);
        }),
      )
      .subscribe(campaign => {
        if (campaign) {
          this.campaign.set(campaign);
          this.gmScreenContext.setCampaign(campaign);
          if (this.canManage()) {
            this.gmNotes.open(campaign);
            this.live.start();
          }
        }
        this.loading.set(false);
      });
  }
}
