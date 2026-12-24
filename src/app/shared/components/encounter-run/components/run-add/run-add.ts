import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { DiceRollerService } from '../../../../../core/services/dice-roller.service';
import { CampaignService } from '../../../../services/campaign.service';
import { EncounterService } from '../../../../services/encounter.service';
import { ScreenLayout } from '../../../../services/screen-layout.service';
import { DEFAULT_PARTY_SIZE, partyOf } from '../../../../utils/party.utils';
import { Bestiary } from '../../../bestiary/bestiary';
import { AddProgress } from '../../../bestiary/bestiary.model';
import { Popover } from '../../../popover/popover';
import { FightState } from '../../fight-state';
import { ShownFight } from '../../shown-fight';
import { RunRosterProblems } from '../run-roster-problems/run-roster-problems';

/** The window for reinforcements: the bestiary, open for as many picks as the GM likes. */
@Component({
  selector: 'app-run-add',
  templateUrl: './run-add.html',
  styleUrl: './run-add.css',
  imports: [Bestiary, Popover, RunRosterProblems],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunAdd {
  private readonly campaignService = inject(CampaignService);
  private readonly encounterService = inject(EncounterService);
  protected readonly screen = inject(ScreenLayout);

  readonly fight = input.required<FightState>();
  readonly shown = input.required<ShownFight>();
  /** The button that opened it. */
  readonly origin = input.required<HTMLElement>();

  /** With what was clicked beside the window, if that closed it. */
  readonly closed = output<EventTarget | void>();

  /** Whether the next ones count as acted. */
  readonly actsNow = signal(false);

  // Computed, so that a change to the fight, such as a mark, doesn't load these again.
  private readonly encounterId = computed(() => this.fight().run()?.encounterId);
  /** Only needed for a fight that doesn't say how many play. */
  private readonly campaignId = computed(() => (this.fight().run()?.partySize === undefined ? this.fight().run()?.campaignId : undefined));
  private readonly campaign = rxResource({
    params: () => this.campaignId(),
    stream: ({ params }) => this.campaignService.getCampaign(params, 'playerCharacters'),
  });
  readonly partySize = computed(() => {
    const party = this.campaign.hasValue() ? partyOf(this.campaign.value()) : null;
    return this.fight().run()?.partySize ?? party?.size ?? DEFAULT_PARTY_SIZE;
  });

  /** The list starts on the encounter's tier, if it has one and the GM may see it. */
  private readonly encounter = rxResource({
    params: () => this.encounterId(),
    stream: ({ params }) => this.encounterService.getEncounter(params),
  });
  readonly tier = computed(() => (this.encounter.hasValue() ? this.encounter.value().tier ?? undefined : undefined));

  readonly inFight = computed(() => {
    const counts = new Map<number, number>();
    for (const { adversaryId } of this.fight().run()?.adversaries ?? []) counts.set(adversaryId, (counts.get(adversaryId) ?? 0) + 1);
    return counts;
  });

  readonly addProgress = computed(() => {
    const progress = new Map<number, AddProgress>();
    for (const { kind, id, count, state } of this.fight().rosterChanges.all()) {
      if (kind !== 'add') continue;
      const before = progress.get(id) ?? { onTheWay: 0, failed: 0, unknown: 0 };
      const field = state === 'sending' ? 'onTheWay' : state;
      progress.set(id, { ...before, [field]: before[field] + count });
    }
    return progress;
  });

  constructor() {
    // Its tray would lie over this window.
    inject(DiceRollerService).close();
  }

  onActsNow({ target }: Event): void {
    this.actsNow.set((target as HTMLInputElement).checked);
  }
}
