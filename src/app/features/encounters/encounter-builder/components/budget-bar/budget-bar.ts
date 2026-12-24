import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { BattleBudget } from '../../../../../shared/utils/battle-points.utils';
import { FightRow } from '../../fight.model';
import { BattlePointMeter, leftLabel } from '../battle-point-meter/battle-point-meter';

/** On a phone, the budget along the bottom. It opens and closes "This fight" over the list. */
@Component({
  selector: 'app-budget-bar',
  templateUrl: './budget-bar.html',
  styleUrl: './budget-bar.css',
  imports: [BattlePointMeter],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetBar {
  readonly rows = input.required<readonly FightRow[]>();
  readonly budget = input.required<BattleBudget>();
  readonly open = input.required<boolean>();

  readonly toggled = output<void>();

  readonly left = computed(() => leftLabel(this.budget().left));
  readonly count = computed(() => this.rows().reduce((sum, row) => sum + row.copies.length, 0));
}
