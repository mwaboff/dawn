import { Injectable, effect, inject, untracked } from '@angular/core';

import { FightList } from '../../../shared/components/encounter-switcher/fight-list';
import { GmScreenContext } from './gm-screen-context.service';

/**
 * The campaign's fights, whoever started them. Provided by the campaign page, like {@link GmScreenContext}.
 * Loaded when the page opens and when the GM comes back to it.
 */
@Injectable()
export class CampaignFights extends FightList {
  private readonly context = inject(GmScreenContext);

  constructor() {
    super();
    effect(() => {
      const campaignId = this.context.campaignId();
      if (campaignId === null) return;
      untracked(() => {
        this.setCampaign(campaignId);
        this.reload();
      });
    });
  }

  /** Also asked for by the page, which may not know its campaign yet. */
  override reload(): void {
    if (this.context.campaignId() !== null) super.reload();
  }
}
