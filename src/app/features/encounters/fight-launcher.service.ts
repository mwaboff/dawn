import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { Observable, Subject, catchError, filter, map, of, switchMap, takeUntil, tap, timeout } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { FightStarter } from '../../shared/components/encounter-run/fight-starter';
import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { CampaignService } from '../../shared/services/campaign.service';
import { LastFight } from '../../shared/services/last-fight.service';
import { isCampaignGameMaster } from '../../shared/utils/campaign-access.utils';
import { ANSWER_TIMEOUT_MS } from '../../shared/utils/save-queue';
import { encounterRunPath } from './encounter-routes';

/** Starts and opens a fight from outside the fight itself: a campaign's on its GM screen, another on its own page. */
@Injectable({ providedIn: 'root' })
export class FightLauncher {
  private readonly starter = inject(FightStarter);
  private readonly router = inject(Router);
  private readonly lastFight = inject(LastFight);
  private readonly campaigns = inject(CampaignService);
  private readonly auth = inject(AuthService);

  private readonly opening = new Subject<{ run: EncounterRunResponse; replaceUrl: boolean }>();

  constructor() {
    this.opening.pipe(
      switchMap(({ run, replaceUrl }) => this.hasGmScreenFor(run.campaignId).pipe(
        // Not once the GM has gone somewhere else meanwhile.
        takeUntil(this.router.events.pipe(filter(event => event instanceof NavigationStart))),
        map(onGmScreen => ({ run, onGmScreen, replaceUrl })),
      )),
      takeUntilDestroyed(),
    ).subscribe(({ run, onGmScreen, replaceUrl }) => this.show(run, onGmScreen, replaceUrl));
  }

  start(encounterId: number, campaignId: number | undefined, editedAt: string | undefined): Observable<EncounterRunResponse> {
    // The server lets only a game master start a fight in a campaign, so there is nothing to ask.
    return this.starter.start(encounterId, campaignId, editedAt).pipe(tap(run => this.show(run, !!run.campaignId)));
  }

  /**
   * Goes to where this fight is run, in progress or ended. Starts nothing.
   *
   * @param replaceUrl for a page that only passes the fight on, so that Back doesn't lead to it
   */
  open(run: EncounterRunResponse, { replaceUrl = false } = {}): void {
    this.opening.next({ run, replaceUrl });
  }

  /** A GM who no longer runs the campaign still has their fight, but only on its own page. */
  private hasGmScreenFor(campaignId: number | undefined): Observable<boolean> {
    if (!campaignId) return of(false);
    return this.campaigns.getCampaign(campaignId).pipe(
      timeout(ANSWER_TIMEOUT_MS),
      // The same rule as the GM screen's own.
      map(campaign => isCampaignGameMaster(campaign, this.auth.user()?.id) || this.auth.isAdmin()),
      catchError(() => of(false)),
    );
  }

  private show(run: EncounterRunResponse, onGmScreen: boolean, replaceUrl = false): void {
    if (onGmScreen) {
      this.lastFight.showOnArrival(run.campaignId!, run.id);
      this.router.navigate(['/campaign', run.campaignId, 'gm-screen'], { replaceUrl });
    } else {
      this.router.navigate([encounterRunPath(run.encounterId)], { queryParams: { fight: run.id }, replaceUrl });
    }
  }
}
