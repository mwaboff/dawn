import { Injectable, inject } from '@angular/core';
import { Observable, tap, timeout } from 'rxjs';

import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterRunService } from '../../services/encounter-run.service';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { Fights } from './fights';

/** Starts a fight of an encounter, wherever the button for it is. */
@Injectable({ providedIn: 'root' })
export class FightStarter {
  private readonly runService = inject(EncounterRunService);
  private readonly fights = inject(Fights);

  /**
   * The server gives back the fight in progress if there is one already, so trying again is safe. Such a
   * fight says so where it shows, if it has marks or lacks edits made since it started.
   *
   * @param editedAt when the encounter was last edited, as far as the screen with the button knows
   */
  start(encounterId: number, campaignId: number | undefined, editedAt: string | undefined): Observable<EncounterRunResponse> {
    return this.runService.startRun(encounterId, { campaignId }).pipe(
      timeout(ANSWER_TIMEOUT_MS),
      tap(run => this.fights.get(run.id).checkForEarlierMarks(run, editedAt)),
    );
  }
}
