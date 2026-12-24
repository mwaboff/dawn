import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';

import { EncounterSwitcher } from '../../../../../shared/components/encounter-switcher/encounter-switcher';
import { FightList } from '../../../../../shared/components/encounter-switcher/fight-list';
import { EncounterRunResponse } from '../../../../../shared/models/encounter-run-api.model';
import { ENCOUNTERS_LIST_PATH, ENCOUNTER_NEW_PATH, encounterEditPath } from '../../../../encounters/encounter-routes';
import { CampaignFights } from '../../campaign-fights.service';
import { GmScreenContext } from '../../gm-screen-context.service';
import { LastFight } from '../../../../../shared/services/last-fight.service';

/**
 * The Fight tab. It starts with the fight that was asked for elsewhere, or else with the one in progress that
 * the GM last opened on this device, or else with the newest one in progress, or else with the list of encounters.
 */
@Component({
  selector: 'app-encounter-builder-panel',
  templateUrl: './encounter-builder-panel.html',
  styles: ':host { display: block; height: 100%; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncounterSwitcher],
  providers: [{ provide: FightList, useExisting: CampaignFights }],
})
export class EncounterBuilderPanel {
  private readonly context = inject(GmScreenContext);
  private readonly fights = inject(CampaignFights);
  private readonly lastFight = inject(LastFight);

  readonly newPath = ENCOUNTER_NEW_PATH;
  readonly listPath = ENCOUNTERS_LIST_PATH;
  readonly editPath = encounterEditPath;

  /** The fight on screen. Undefined until the fights are known, so that the list doesn't show only to go away again. */
  readonly runId = signal<number | null | undefined>(undefined);

  constructor() {
    effect(() => {
      const isKnown = this.fights.hasLoaded() || this.fights.loadFailed();
      if (isKnown && this.runId() === undefined) untracked(() => this.runId.set(this.fightToStartWith()));
    });
  }

  onOpened(run: EncounterRunResponse): void {
    const campaignId = this.context.campaignId();
    if (campaignId !== null) this.lastFight.remember(campaignId, run.id);
    this.runId.set(run.id);
  }

  /** One that has ended meanwhile is not among those in progress. One that was asked for shows even so. */
  private fightToStartWith(): number | null {
    const campaignId = this.context.campaignId();
    const askedFor = campaignId === null ? null : this.lastFight.takeRequest(campaignId);
    if (askedFor !== null) return askedFor;
    const lastId = campaignId === null ? null : this.lastFight.read(campaignId);
    const inProgress = this.fights.inProgress();
    return (inProgress.find(({ id }) => id === lastId) ?? inProgress[0])?.id ?? null;
  }
}
