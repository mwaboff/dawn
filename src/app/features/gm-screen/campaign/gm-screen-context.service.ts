import { Injectable, OnDestroy, WritableSignal, inject, signal } from '@angular/core';
import { EMPTY } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { FearChange, FightFear } from '../../../shared/components/encounter-run/fight-fear';
import { CampaignService } from '../../../shared/services/campaign.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { ChangeKeeper, UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { SaveQueue } from '../../../shared/utils/save-queue';

const FEAR = 'fear';

/**
 * Shared state for the campaign GM screen panels.
 *
 * Deliberately NOT `providedIn: 'root'`: the campaign page shell lists it in its `providers`, so
 * each campaign page gets a fresh instance and the public `/gm-screen` page never provides it.
 *
 * `campaign()` holds what the server last answered. `fear` is what the GM sees: ahead of the server
 * while a change is being saved, and also after that failed.
 */
@Injectable()
export class GmScreenContext implements ChangeKeeper, FightFear, OnDestroy {
  private readonly campaignService = inject(CampaignService);
  private readonly authService = inject(AuthService);
  private readonly unsavedChanges = inject(UnsavedChanges);

  private userId?: number;
  /** For the queues of this page: nothing goes out under another login than the one it was opened with. */
  readonly isSameUser = () => this.authService.user()?.id === this.userId;

  readonly campaign = signal<CampaignResponse | null>(null);
  readonly campaignId = signal<number | null>(null);
  readonly fear = signal(0);
  readonly fearSaving = signal(false);
  readonly fearFailed = signal(false);
  /** `isDropped` of every change to Fear that isn't saved, oldest first. */
  private unsavedFear: WritableSignal<boolean>[] = [];
  private isLeft = false;
  /** The page that shows this campaign now, once it has taken over from this one. */
  private nextPage: GmScreenContext | null = null;

  /**
   * Everything saved on the campaign itself: Fear and the notes. Load the campaign again through this
   * queue too, or an answer from before the last save can put old values back.
   *
   * There is nothing to recover after a missing answer: the change stays on screen as unsaved, and
   * saving it a second time does no harm.
   *
   * It is another one after {@link setCampaign} if the page before is still saving Fear, or could not.
   */
  saves = new SaveQueue(() => EMPTY, this.isSameUser);

  constructor() {
    this.unsavedChanges.watch(this);
  }

  ngOnDestroy(): void {
    this.isLeft = true;
    if (this.fearFailed()) this.markUnsavedFear(true);
  }

  readonly about = () => `Fear ${this.campaignId()}`;

  /** Called by the page shell once the campaign loads. */
  setCampaign(campaign: CampaignResponse): void {
    this.userId = this.authService.user()?.id;
    this.campaign.set(campaign);
    this.campaignId.set(campaign.id);
    this.fear.set(campaign.fear);
    this.takeOver();
  }

  /**
   * Takes in an answer, except for Fear while the GM's own change to it isn't saved.
   *
   * The PATCH endpoints answer with an *un-expanded* campaign, so `playerCharacters`,
   * `nonPlayerCharacters` and friends are absent from the payload rather than empty. Assigning the
   * response wholesale would drop the party roster the page shell loaded, leaving the sheet viewer
   * on its empty state until a full reload -- so absent keys keep their current value.
   */
  patchCampaign(campaign: CampaignResponse): void {
    this.campaign.update(current => {
      if (current === null) return campaign;
      const present = Object.entries(campaign).filter(([, value]) => value !== undefined);
      return { ...current, ...(Object.fromEntries(present) as Partial<CampaignResponse>) };
    });
    this.campaignId.set(campaign.id);
    if (!this.isFearUnsaved()) this.fear.set(campaign.fear);
  }

  /** True while a change to Fear is waiting, on its way or failed. */
  isFearUnsaved(): boolean {
    return this.saves.isUnsaved(FEAR);
  }

  setFear(fear: number): FearChange {
    const isDropped = signal(false);
    const id = this.campaignId();
    // What a page that was left knows of the Fear may be old, and would be saved over the Fear of now.
    if (id === null || this.isLeft) return { isDropped: signal(true) };

    this.unsavedFear.push(isDropped);
    this.fear.set(fear);
    this.fearSaving.set(true);
    this.fearFailed.set(false);
    // Not tied to the page: a save that is waiting when the GM leaves still has to finish.
    this.saves.addLatest(FEAR, this.campaignService.updateFear(id, fear)).subscribe({
      next: campaign => this.onFearSaved(isDropped, campaign),
      error: () => this.onFearFailed(fear),
    });
    return { isDropped };
  }

  /** What could not be saved, by name. Empty if nothing. */
  failedText(): string {
    return this.fearFailed() ? `Fear ${this.fear()}` : '';
  }

  isSaving(): boolean {
    return this.fearSaving();
  }

  unsavedText(): string {
    return this.isFearUnsaved() ? `Fear ${this.fear()}` : '';
  }

  /** For a GM who leaves although Fear could not be saved. */
  giveUpFailedChange(): void {
    if (!this.fearFailed()) return;
    this.saves.giveUp(FEAR);
    this.fearFailed.set(false);
    this.fear.update(fear => this.campaign()?.fear ?? fear);
    this.dropUnsavedFear();
  }

  /** Drops a change that couldn't be saved and shows the server's Fear again. */
  dropFearChange(): void {
    const campaign = this.campaign();
    if (campaign === null) return;

    this.saves.giveUp(FEAR);
    this.fearFailed.set(false);
    this.fear.set(campaign.fear);
    this.dropUnsavedFear();
    // The last answer can be old by now. If this fails too, it is still the best one there is.
    this.saves.add(this.campaignService.getCampaign(campaign.id)).subscribe({
      next: latest => this.patchCampaign(latest),
      error: () => undefined,
    });
  }

  /**
   * A GM who comes straight back finds a new page, while the one before may still be saving Fear, or could
   * not. This page then goes on with the same value and queue, and gets the answers the other one waits for.
   */
  private takeOver(): void {
    const before = this.unsavedChanges.takeOver<GmScreenContext>(this);
    if (!before) return;

    before.nextPage = this;
    this.saves = before.saves;
    this.unsavedFear = before.unsavedFear;
    this.markUnsavedFear(false);
    this.fear.set(before.fear());
    this.fearSaving.set(before.fearSaving());
    this.fearFailed.set(before.fearFailed());
  }

  private onFearSaved(isDropped: WritableSignal<boolean>, campaign: CampaignResponse): void {
    if (this.nextPage) {
      this.nextPage.onFearSaved(isDropped, campaign);
      return;
    }
    // Each save sends all of the Fear, so those before it are saved too.
    this.unsavedFear = this.unsavedFear.slice(this.unsavedFear.indexOf(isDropped) + 1);
    this.fearSaving.set(this.isFearUnsaved());
    this.fearFailed.set(false);
    this.patchCampaign(campaign);
  }

  private onFearFailed(fear: number): void {
    if (this.nextPage) {
      this.nextPage.onFearFailed(fear);
      return;
    }
    // A newer change has its own answer coming.
    if (this.fear() !== fear) return;
    this.fearSaving.set(false);
    this.fearFailed.set(true);
    // Only a page that takes over can try it again.
    if (this.isLeft) this.markUnsavedFear(true);
  }

  private dropUnsavedFear(): void {
    this.markUnsavedFear(true);
    this.unsavedFear = [];
  }

  private markUnsavedFear(isDropped: boolean): void {
    this.unsavedFear.forEach(change => change.set(isDropped));
  }
}
