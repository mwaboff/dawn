import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { CampaignService } from '../../../shared/services/campaign.service';
import { MAX_PAGE_SIZE } from '../../../shared/utils/all-pages.utils';
import { isCampaignGameMaster } from '../../../shared/utils/campaign-access.utils';
import { Party, partyOf } from '../../../shared/utils/party.utils';

/** The campaigns the user runs, with their player characters. */
@Injectable()
export class EncounterCampaigns {
  private readonly campaignService = inject(CampaignService);
  private readonly authService = inject(AuthService);

  /** Null until they are known. */
  readonly list = signal<readonly CampaignResponse[] | null>(null);
  readonly failed = signal(false);

  /** Gives null when it failed. */
  load(): Observable<readonly CampaignResponse[] | null> {
    this.failed.set(false);
    return this.campaignService.getMyCampaigns(0, MAX_PAGE_SIZE, 'playerCharacters').pipe(
      map(page => page.content.filter(campaign => isCampaignGameMaster(campaign, this.authService.user()?.id))),
      tap(campaigns => this.list.set(campaigns)),
      catchError(() => {
        this.failed.set(true);
        return of(null);
      }),
    );
  }

  find(campaignId: number | undefined): CampaignResponse | undefined {
    return this.list()?.find(campaign => campaign.id === campaignId);
  }

  party(campaignId: number | undefined): Party | null {
    const campaign = this.find(campaignId);
    return campaign ? partyOf(campaign) : null;
  }
}
