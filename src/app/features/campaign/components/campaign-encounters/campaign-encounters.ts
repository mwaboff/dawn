import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../../core/services/auth.service';
import { FightList } from '../../../../shared/components/encounter-switcher/fight-list';
import { SaveProblem } from '../../../../shared/components/save-problem/save-problem';
import { CampaignResponse } from '../../../../shared/models/campaign-api.model';
import { EncounterResponse } from '../../../../shared/models/encounter-api.model';
import { EncounterService } from '../../../../shared/services/encounter.service';
import { pointsText } from '../../../../shared/utils/encounter-points.utils';
import { NO_ADVERSARIES, tierRangeLabel } from '../../../../shared/utils/encounter-tier.utils';
import { encounterFight } from '../../../encounters/encounter-fight';
import { ENCOUNTERS_LIST_PATH, encounterEditPath } from '../../../encounters/encounter-routes';
import { ListFightStarts } from '../../../encounters/list-fight-starts.service';

/** The GM's own encounters for a campaign, on its page. */
@Component({
  selector: 'app-campaign-encounters',
  templateUrl: './campaign-encounters.html',
  styleUrl: './campaign-encounters.css',
  imports: [RouterLink, SaveProblem],
  providers: [FightList, ListFightStarts],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignEncounters {
  private readonly encounterService = inject(EncounterService);
  private readonly fights = inject(FightList);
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
  readonly rows = computed(() => (this.encounters.hasValue() ? this.encounters.value() : []).map(encounter => ({
    encounter,
    summary: summaryOf(encounter),
    fight: encounterFight(encounter.id, encounter.campaignId, this.fights.all()),
  })));

  constructor() {
    effect(() => {
      const campaignId = this.campaign().id;
      untracked(() => {
        this.fights.setCampaign(campaignId);
        this.fights.reload();
      });
    });
  }
}

function summaryOf(encounter: EncounterResponse): string {
  if (encounter.adversaries.length === 0) return NO_ADVERSARIES;
  return `${tierRangeLabel(encounter)} · ${pointsText(encounter)}`;
}
