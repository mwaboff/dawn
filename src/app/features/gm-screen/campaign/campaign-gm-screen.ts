import { Component, ChangeDetectionStrategy, DestroyRef, OnInit, inject, input, signal, computed, effect, numberAttribute, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { CampaignService } from '../../../shared/services/campaign.service';
import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { GmScreenContext } from './gm-screen-context.service';
import { GmNotes } from './gm-notes.service';
import { LiveStatus } from './live-status/live-status';
import { CampaignCountdowns } from './campaign-countdowns.service';
import { CampaignFights } from './campaign-fights.service';
import { CampaignLive, GM_SCREEN_EXPAND } from './campaign-live.service';
import { PartySheets } from './party-sheets.service';
import { JournalLive } from '../../../shared/components/journal/journal-live.service';
import { FearSharing } from '../../../shared/components/journal/table/fear-sharing';
import { GameTable } from '../../../shared/components/journal/table/game-table.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { FIGHT_FEAR } from '../../../shared/components/encounter-run/fight-fear';
import { Fights } from '../../../shared/components/encounter-run/fights';
import { losingChangesText } from '../../../shared/services/unsaved-changes.service';
import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { PinnedRulesPanel } from './panels/pinned-rules-panel/pinned-rules-panel';
import { PartyCharacter } from './panels/sheet-viewer-panel/components/party-character/party-character';
import { PressedCharacter, SheetViewerPanel } from './panels/sheet-viewer-panel/sheet-viewer-panel';
import { TableStage } from './table-stage/table-stage';
import { TableTop } from './table-top/table-top';
import { ScreenLayout } from '../../../shared/services/screen-layout.service';
import { isCampaignGameMaster } from '../../../shared/utils/campaign-access.utils';

/** Unsaved notes normally stay on the device. This is for when it couldn't keep them. */
const NOTES_WARNING = 'Your last notes are not saved yet, and this device could not keep a copy. They could be lost.';

/**
 * The GM's screen for running a session: Fear and countdowns above, the party beside, and one tab at a
 * time in the middle. A tablet held upright has the party above, and a phone shows one thing at a time
 * with the tabs at the bottom. Nothing but the panes themselves scrolls.
 */
@Component({
  selector: 'app-campaign-gm-screen',
  templateUrl: './campaign-gm-screen.html',
  styleUrl: './campaign-gm-screen.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialog, LiveStatus, PartyCharacter, PinnedRulesPanel, RouterLink, SheetViewerPanel, TableStage, TableTop],
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
  // Component-scoped so each campaign page gets its own context; the public
  // /gm-screen page never provides these tokens at all.
  providers: [GmScreenContext, { provide: FIGHT_FEAR, useExisting: GmScreenContext }, GmNotes, CampaignCountdowns, CampaignFights, PartySheets, CampaignLive, JournalLive, GameTable, FearSharing],
})
export class CampaignGmScreen implements OnInit, HoldsChanges {
  private readonly campaignService = inject(CampaignService);
  private readonly authService = inject(AuthService);
  private readonly gmScreenContext = inject(GmScreenContext);
  private readonly gmNotes = inject(GmNotes);
  private readonly countdowns = inject(CampaignCountdowns);
  private readonly fights = inject(Fights);
  private readonly live = inject(CampaignLive);
  private readonly journalLive = inject(JournalLive);
  private readonly fearSharing = inject(FearSharing);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly screen = inject(ScreenLayout);

  protected readonly layout = this.screen.kind;
  protected readonly isPhone = this.screen.isPhone;
  /** Without the menu, where that would take too much of the height. "‹" leads back to the campaign. */
  protected readonly isBare = computed(() => this.isPhone() || this.layout() === 'upright');

  /** From the address. Not a number when it is not a usable id. One screen shows one campaign: see {@link PageReuseStrategy}. */
  readonly id = input.required({ transform: numberAttribute });

  /** From the address, for a link that leads to one tab. */
  readonly tab = input<string>();
  protected startTab?: string;

  readonly campaign = signal<CampaignResponse | null>(null);
  readonly loading = signal(true);
  readonly errorStatus = signal<number | null>(null);
  /** Set while the GM is asked whether to leave without saving. */
  readonly answerLeaving = signal<((leave: boolean) => void) | null>(null);
  private readonly stage = viewChild(TableStage);
  /** The character open over the stage. */
  readonly openCharacter = signal<PressedCharacter | null>(null);

  readonly canManage = computed(() =>
    isCampaignGameMaster(this.campaign(), this.authService.user()?.id) || this.authService.isAdmin(),
  );

  constructor() {
    effect(() => {
      // Nothing is left to lose, so go where the GM was heading.
      if (this.answerLeaving() && !this.leavingWarning()) this.onLeavingAnswered(true);
    });
  }

  ngOnInit(): void {
    this.startTab = this.tab();
    const id = this.id();
    if (!id) {
      this.errorStatus.set(404);
      this.loading.set(false);
      return;
    }
    this.loadCampaign(id);
  }

  /** A second press on the same name closes the character again. */
  onCharacterPressed(pressed: PressedCharacter): void {
    this.openCharacter.update(open => (open?.id === pressed.id ? null : pressed));
  }

  /** For the rules, which the character would cover. */
  closeCharacter(): void {
    const open = this.openCharacter();
    if (!open) return;
    // The focus must not go with the window: the rules remember it, as the place to lead back to.
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.closest('app-party-character')) open.origin.focus({ preventScroll: true });
    this.openCharacter.set(null);
  }

  /**
   * What the GM would lose by leaving now, in one text so that they are asked only once. Empty if nothing.
   *
   * A method, because a `computed` wouldn't notice a fight that is opened later.
   */
  leavingWarning(): string {
    const failed = [this.gmScreenContext.failedText(), this.countdowns.failedText(), this.fights.failedText()].filter(Boolean).join('; ');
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
    // The browser's Back. The router then goes forward again to this page.
    if (this.router.currentNavigation()?.trigger === 'popstate' && this.stage()?.closeFront()) return false;
    this.onLeavingAnswered(false);
    if (!this.authService.user() || !this.leavingWarning()) return true;
    return new Promise(resolve => this.answerLeaving.set(resolve));
  }

  onLeavingAnswered(leave: boolean): void {
    if (leave) {
      // Before the fights, which give back the Fear of spotlights that were not saved.
      this.gmScreenContext.giveUpFailedChange();
      this.fights.giveUpFailedChanges();
      this.countdowns.giveUpFailedValues();
    }
    this.answerLeaving()?.(leave);
    this.answerLeaving.set(null);
  }

  /** Fear and countdowns can still wait for an answer, and closing the page would drop them. After a link they are still sent. */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.leavingWarning() || this.gmScreenContext.fearSaving() || this.countdowns.hasUnsavedValues()) event.preventDefault();
  }

  /** Or a page that is loaded again, as a phone does by itself, would leave the tab the GM is on by then. */
  private forgetStartTab(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: null }, queryParamsHandling: 'merge', replaceUrl: true });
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
          if (this.canManage()) {
            // Starts the page's services, which load more. The server refuses that to a player.
            this.gmScreenContext.setCampaign(campaign);
            this.gmNotes.open(campaign);
            this.live.start();
            this.fearSharing.start(id);
            this.journalLive.start(id);
            if (this.startTab) this.forgetStartTab();
          }
        }
        this.loading.set(false);
      });
  }
}
