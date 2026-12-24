import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';

import { FightStarter } from '../../shared/components/encounter-run/fight-starter';
import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { LastFight } from '../../shared/services/last-fight.service';
import { encounterRunPath } from './encounter-routes';

/** Starts and opens fights from outside a fight's own page. */
@Injectable({ providedIn: 'root' })
export class FightLauncher {
  private readonly starter = inject(FightStarter);
  private readonly lastFight = inject(LastFight);
  private readonly router = inject(Router);

  /** Unsubscribe to stop a fight that is still on its way from pulling the GM away. */
  start(encounterId: number, campaignId: number | undefined): Observable<EncounterRunResponse> {
    return this.starter.start(encounterId, campaignId).pipe(tap(run => this.open(run)));
  }

  /** Goes to where this fight is run, in progress or ended. Starts nothing. */
  open(run: EncounterRunResponse): void {
    if (run.campaignId == null) {
      this.router.navigate([encounterRunPath(run.encounterId)], { queryParams: { fight: run.id } });
      return;
    }
    this.lastFight.showOnArrival(run.campaignId, run.id);
    this.router.navigate(['/campaign', run.campaignId, 'gm-screen']);
  }
}
