import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { costText, featureCosts } from '../../../../../../utils/feature-cost.utils';
import { CardFeature } from '../../../../../daggerheart-card/daggerheart-card.model';
import { RosterEntry } from '../../../../roster';
import { ShownFight } from '../../../../shown-fight';

/** A button for each thing that a feature costs. Where there is no Fear counter, that cost is only said. */
@Component({
  selector: 'app-run-costs',
  templateUrl: './run-costs.html',
  styleUrls: ['../run-button.css', './run-costs.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunCosts {
  readonly fight = input.required<ShownFight>();
  readonly feature = input.required<CardFeature>();
  /** Whose feature it is. Leave it out for the environment, which has no Stress or HP of its own. */
  readonly entry = input<RosterEntry>();

  readonly costs = computed(() => featureCosts(this.feature(), this.entry()?.statBlock?.name)
    .filter(({ resource }) => resource === 'fear' || this.entry() !== undefined)
    .map(cost => {
      const isButton = !this.fight().isReadonly() && (cost.resource !== 'fear' || this.fight().fear() !== undefined);
      const isEnough = this.fight().canPay(cost, this.entry());
      return { cost, isButton, isEnough, verb: cost.resource === 'fear' ? 'Spend' : 'Mark', amount: costText(cost) };
    }));
}
