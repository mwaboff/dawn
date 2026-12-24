import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { CampaignService } from '../../../shared/services/campaign.service';
import { isCampaignGameMaster } from '../../../shared/utils/campaign-access.utils';
import { onPageReturn } from '../../../shared/utils/page-return.utils';
import { GmNotes } from './gm-notes.service';
import { GmScreenContext } from './gm-screen-context.service';
import { PartySheets } from './party-sheets.service';

/** The parts of the campaign that the GM screen shows. */
export const GM_SCREEN_EXPAND = 'playerCharacters,nonPlayerCharacters';

const CHECK_EVERY_MS = 4_000;
/** The wait after the first failure in a row, the second, and every one after that. */
const AFTER_FAILURE_MS = [8_000, 16_000, 30_000];

/** With `failing` it goes on trying. The other three have stopped. */
export type LiveConnection = 'live' | 'failing' | 'signedOut' | 'notGameMaster' | 'gone';

const STOPPED_BY: Partial<Record<number, LiveConnection>> = { 401: 'signedOut', 403: 'notGameMaster', 404: 'gone' };

/**
 * Keeps Fear, the notes and the party current while the campaign page is open. Provided by that page,
 * like {@link GmScreenContext}, which holds the campaign.
 *
 * It asks for the campaign, one request at a time, and then loads the sheets that changed. What the GM
 * is doing goes first: the context keeps unsaved Fear, and {@link GmNotes} keeps unsaved text.
 */
@Injectable()
export class CampaignLive {
  private readonly context = inject(GmScreenContext);
  private readonly gmNotes = inject(GmNotes);
  private readonly partySheets = inject(PartySheets);
  private readonly campaignService = inject(CampaignService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly connection = signal<LiveConnection>('live');
  /** When the server last answered, in milliseconds since 1970. */
  readonly lastChecked = signal(Date.now());
  /** True from `checkNow()` until everything it loads has arrived or failed. */
  readonly checkingNow = signal(false);

  private hasStarted = false;
  private isChecking = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    onPageReturn(() => {
      // Signing in again happens in another tab, so that is worth another try.
      if (this.connection() !== 'notGameMaster' && this.connection() !== 'gone') this.check();
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.timer));
  }

  /** Called by the page once the campaign is on screen. Checks at once, because a save may have been slower. */
  start(): void {
    this.hasStarted = true;
    this.lastChecked.set(Date.now());
    this.partySheets.loadChanged();
    this.check();
  }

  /** Loads every sheet again, also those that seem unchanged. */
  checkNow(): void {
    if (this.checkingNow() || !this.canCheck()) return;
    this.checkingNow.set(true);
    this.check();
  }

  private canCheck(): boolean {
    return this.hasStarted && this.authService.user() !== null;
  }

  private check(): void {
    const id = this.context.campaignId();
    if (this.isChecking || id === null || !this.canCheck()) return;

    clearTimeout(this.timer);
    this.isChecking = true;
    // In the queue with the saves, so that an answer never brings values from before one.
    this.context.saves.add(this.campaignService.getCampaign(id, GM_SCREEN_EXPAND))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: campaign => this.onAnswer(campaign),
        error: (error: unknown) => this.onFailed(error),
      });
  }

  private onAnswer(campaign: CampaignResponse): void {
    this.isChecking = false;
    if (!this.canCheck()) {
      this.checkingNow.set(false);
      return;
    }
    if (!isCampaignGameMaster(campaign, this.authService.user()?.id) && !this.authService.isAdmin()) {
      this.checkingNow.set(false);
      this.connection.set('notGameMaster');
      return;
    }

    this.failures = 0;
    this.connection.set('live');
    this.lastChecked.set(Date.now());
    this.context.patchCampaign(campaign);
    this.gmNotes.takeIn(campaign);
    if (this.checkingNow()) {
      this.partySheets.loadAll().subscribe({ complete: () => this.checkingNow.set(false) });
    } else {
      this.partySheets.loadChanged();
    }
    this.checkAfter(CHECK_EVERY_MS);
  }

  private onFailed(error: unknown): void {
    this.isChecking = false;
    this.checkingNow.set(false);
    const stoppedBy = error instanceof HttpErrorResponse ? STOPPED_BY[error.status] : undefined;
    this.connection.set(stoppedBy ?? 'failing');
    if (stoppedBy) return;

    this.checkAfter(AFTER_FAILURE_MS[Math.min(this.failures, AFTER_FAILURE_MS.length - 1)]);
    this.failures++;
  }

  private checkAfter(ms: number): void {
    this.timer = setTimeout(() => {
      // Nobody is looking. The next check is when the GM comes back.
      if (!document.hidden) this.check();
    }, ms);
  }
}
