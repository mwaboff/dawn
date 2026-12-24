import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ignoreHeldEnter, isSecondClick } from '../../../../../../utils/double-click.utils';
import { FeatureCost, costText, featureCosts } from '../../../../../../utils/feature-cost.utils';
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

  /** Not as an expression in the template: a listener that returns `false` prevents the key, also Tab. */
  onKeydown(cost: FeatureCost, event: KeyboardEvent): void {
    if (!cost.isRepeatable) ignoreHeldEnter(event);
  }

  /** A double click pays once, but where the GM decides how often to pay, fast clicks all count. */
  onPay(cost: FeatureCost, event: MouseEvent): void {
    if (cost.isRepeatable || !isSecondClick(event)) this.fight().pay(cost, this.entry());
  }
}
