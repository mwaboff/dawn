import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { SaveProblem } from '../../../../shared/components/save-problem/save-problem';
import { CampaignResponse } from '../../../../shared/models/campaign-api.model';
import { EncounterResponse } from '../../../../shared/models/encounter-api.model';
import { EncounterRunService } from '../../../../shared/services/encounter-run.service';
import { EncounterService } from '../../../../shared/services/encounter.service';
import { tierRangeLabel } from '../../../../shared/utils/encounter-tier.utils';
import { ENCOUNTERS_LIST_PATH, encounterEditPath } from '../../../encounters/encounter-routes';
import { ListFightStarts, isFighting } from '../../../encounters/list-fight-starts.service';

/** The GM's own encounters for a campaign, on its page. */
@Component({
  selector: 'app-campaign-encounters',
  templateUrl: './campaign-encounters.html',
  styleUrl: './campaign-encounters.css',
  imports: [RouterLink, SaveProblem],
  providers: [ListFightStarts],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignEncounters {
  private readonly encounterService = inject(EncounterService);
  private readonly runService = inject(EncounterRunService);
  private readonly authService = inject(AuthService);
  readonly starts = inject(ListFightStarts);

  readonly campaign = input.required<CampaignResponse>();

  readonly listPath = ENCOUNTERS_LIST_PATH;
  readonly editPath = encounterEditPath;

  readonly encounters = rxResource({
    params: () => {
      const userId = this.authService.user()?.id;
      return userId === undefined ? undefined : { userId, campaignId: this.campaign().id };
    },
    stream: ({ params: { userId, campaignId } }) => this.encounterService.getOwnEncounters(userId, campaignId),
  });
  private readonly runs = rxResource({
    params: () => this.campaign().id,
    // Without them a button says "Start fight", and the server still gives the fight that is in progress.
    stream: ({ params: campaignId }) => this.runService.getRuns({ campaignId, status: 'ACTIVE' }).pipe(catchError(() => of([]))),
  });

  readonly rows = computed(() => (this.encounters.hasValue() ? this.encounters.value() : []).map(encounter => ({
    encounter,
    summary: summaryOf(encounter),
    isFighting: isFighting(encounter, this.runs.value() ?? []),
  })));
}

function summaryOf(encounter: EncounterResponse): string {
  if (encounter.adversaries.length === 0) return 'No adversaries yet';
  const { spentBattlePoints, suggestedBattlePoints, partySize } = encounter;
  // Without a number of players there is no budget to compare with.
  const points = partySize == null ? `${spentBattlePoints} pts, players not set` : `${spentBattlePoints}/${suggestedBattlePoints} pts`;
  return `${tierRangeLabel(encounter)} · ${points}`;
}
