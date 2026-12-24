import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { FightList } from '../../../shared/components/encounter-switcher/fight-list';
import { EncounterRunResponse } from '../../../shared/models/encounter-run-api.model';

/** The campaign's fights, or the GM's own when they no longer run that campaign. */
@Injectable()
export class RunPageFights extends FightList {
  private readonly refusedCampaigns = new Set<number>();

  override setCampaign(campaignId: number | undefined): void {
    super.setCampaign(campaignId !== undefined && this.refusedCampaigns.has(campaignId) ? undefined : campaignId);
  }

  protected override request(): Observable<EncounterRunResponse[]> {
    const campaignId = this.campaignId();
    return super.request().pipe(catchError((error: unknown) => {
      const isRefused = error instanceof HttpErrorResponse && error.status === 403;
      if (campaignId === undefined || !isRefused) return throwError(() => error);
      this.refusedCampaigns.add(campaignId);
      this.chosenCampaignId.set(undefined);
      return super.request();
    }));
  }
}
