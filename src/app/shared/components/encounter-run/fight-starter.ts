import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, catchError, tap, timeout } from 'rxjs';

import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterRunService } from '../../services/encounter-run.service';
import { EncounterService } from '../../services/encounter.service';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { Fights } from './fights';

/** Starts a fight of an encounter, wherever the button for it is. */
@Injectable({ providedIn: 'root' })
export class FightStarter {
  private readonly runService = inject(EncounterRunService);
  private readonly encounterService = inject(EncounterService);
  private readonly fights = inject(Fights);

  /**
   * The server gives back the fight in progress if there is one already, so trying again is safe. Such a
   * fight says so where it shows, if it has marks or lacks edits made since it started.
   */
  start(encounterId: number, campaignId: number | undefined): Observable<EncounterRunResponse> {
    return this.runService.startRun(encounterId, { campaignId }).pipe(
      timeout(ANSWER_TIMEOUT_MS),
      tap(run => this.sayIfEarlier(encounterId, run)),
    );
  }

  /** The server doesn't say whether the fight is new. */
  private sayIfEarlier(encounterId: number, run: EncounterRunResponse): void {
    const fight = this.fights.get(run.id);
    fight.checkForEarlierMarks(run);
    // Asked for now, because a page's own copy may be from before the last save. Without it, nothing is said.
    this.encounterService.getEncounter(encounterId).pipe(catchError(() => EMPTY))
      .subscribe(encounter => fight.checkForLaterEdits(run, encounter));
  }
}
