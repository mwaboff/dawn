import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';

import { isRefused } from '../../shared/components/encounter-run/fight-refusals';
import { FightStarter } from '../../shared/components/encounter-run/fight-starter';
import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { LastFight } from '../../shared/services/last-fight.service';
import { encounterRunPath } from './encounter-routes';

/** "Start fight" outside a fight's own page: starts it, then goes to where it is run. */
@Injectable({ providedIn: 'root' })
export class FightLauncher {
  private readonly starter = inject(FightStarter);
  private readonly lastFight = inject(LastFight);
  private readonly router = inject(Router);

  /** Unsubscribe to stop a fight that is still on its way from pulling the GM away. */
  start(encounterId: number, campaignId: number | undefined): Observable<EncounterRunResponse> {
    return this.starter.start(encounterId, campaignId).pipe(tap(run => this.open(run)));
  }

  private open(run: EncounterRunResponse): void {
    if (run.campaignId == null) {
      this.router.navigate([encounterRunPath(run.encounterId)], { queryParams: { fight: run.id } });
      return;
    }
    this.lastFight.showOnArrival(run.campaignId, run.id);
    this.router.navigate(['/campaign', run.campaignId, 'gm-screen']);
  }
}

export function startFailedText(name: string, error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return `You don't run the campaign of ${name} any more, so its fight can't start there. Choose another campaign for it, or none.`;
  }
  return isRefused(error) ? `${name} can't be started, because the campaign has ended.` : `Couldn't start ${name}.`;
}
