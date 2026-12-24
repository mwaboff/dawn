import { ChangeDetectionStrategy, Component, input, numberAttribute, viewChild } from '@angular/core';

import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { CampaignGmScreen } from './campaign-gm-screen';

/**
 * `/campaign/:id/gm-screen`. The router keeps this page when the GM goes from one campaign to another,
 * so the screen is built anew for each: its notes, Fear, countdowns and checks belong to one campaign.
 */
@Component({
  selector: 'app-campaign-gm-screen-page',
  imports: [CampaignGmScreen],
  template: `@for (campaignId of [id()]; track campaignId) {
    <app-campaign-gm-screen [id]="campaignId" />
  }`,
  styles: ':host { display: block; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignGmScreenPage implements HoldsChanges {
  /** From the address. Not a number when it is not a usable id. */
  readonly id = input.required({ transform: numberAttribute });

  private readonly screen = viewChild(CampaignGmScreen);

  canLeave(): boolean | Promise<boolean> {
    return this.screen()?.canLeave() ?? true;
  }
}
