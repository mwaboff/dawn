import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { tierForLevel } from '../../../../../shared/utils/tier.utils';
import { EncounterCampaigns } from '../../encounter-campaigns.service';
import { EncounterDraft } from '../../encounter-draft';

/** Which campaign the encounter is for, and what that campaign's characters say about the party. */
@Component({
  selector: 'app-campaign-line',
  templateUrl: './campaign-line.html',
  styleUrl: './campaign-line.css',
  imports: [SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignLine {
  private readonly campaigns = inject(EncounterCampaigns);

  readonly draft = input.required<EncounterDraft>();
  readonly retry = output<void>();

  readonly failed = this.campaigns.failed;

  /** The campaigns to choose from: those still running, and the one the encounter is in. */
  readonly options = computed(() => {
    const chosen = this.draft().campaignId();
    const list = this.campaigns.list() ?? [];
    const options = list
      .filter(campaign => !campaign.isEnded || campaign.id === chosen)
      .map(({ id, name, isEnded }) => ({ id, name: isEnded ? `${name} (ended)` : name }));
    if (chosen === undefined || options.some(option => option.id === chosen)) return options;
    const unknown = this.failed() ? 'Its campaign' : 'Loading…';
    const name = this.campaigns.list() ? "A campaign you don't run any more" : unknown;
    return [...options, { id: chosen, name }];
  });
  /** A GM without a campaign has nothing to choose. */
  readonly shown = computed(() => this.options().length > 0);

  private readonly campaign = computed(() => this.campaigns.find(this.draft().campaignId()));
  readonly party = computed(() => this.campaigns.party(this.draft().campaignId()));
  readonly hasNoCharacters = computed(() => !!this.campaign() && !this.party());
  /** More characters than the budget can count. */
  readonly isCapped = computed(() => {
    const party = this.party();
    return !!party && party.characters > party.size;
  });
  readonly spansTiers = computed(() => {
    const party = this.party();
    return !!party && tierForLevel(party.lowestLevel) !== tierForLevel(party.highestLevel);
  });
  readonly differs = computed(() => {
    const party = this.party();
    return !!party && (party.size !== this.draft().partySize() || party.tier !== this.draft().tier());
  });

  onChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const campaignId = value ? Number(value) : undefined;
    this.draft().chooseCampaign(campaignId, this.campaigns.party(campaignId));
  }

  useParty(): void {
    const party = this.party();
    if (party) this.draft().useParty(party);
  }
}
