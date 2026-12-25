import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DICE_TYPES, RollResult } from '../../../../models/dice-roller.model';
import { countedDie } from '../../../../utils/dice-roll.utils';
import { signed } from '../../../../utils/signed.utils';
import { DieShape } from '../die-shape/die-shape';

/**
 * What stands under the headline number of a roll: which die counts, the damage type, that it is a
 * reaction roll, and always the dice themselves.
 */
@Component({
  selector: 'app-roll-details',
  imports: [DieShape],
  templateUrl: './roll-details.html',
  styleUrl: './roll-details.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RollDetails {
  readonly result = input.required<RollResult>();
  /** Keeps the dice faces blank, so nothing moves when the numbers land. */
  readonly rolling = input(false);

  protected readonly signed = signed;

  /** The one die that counts. */
  protected readonly counted = computed(() => countedDie(this.result().diceResults, this.result()));

  protected readonly dualityDice = computed(() => {
    const duality = this.result().duality;
    return duality
      ? [
          { tone: 'hope' as const, label: 'Hope', value: duality.hope },
          { tone: 'fear' as const, label: 'Fear', value: duality.fear },
        ]
      : [];
  });

  private readonly pools = computed(() =>
    DICE_TYPES.map(type => ({
      type,
      values: this.result().diceResults.filter(die => die.type === type).map(die => die.value),
    })).filter(pool => pool.values.length > 0)
  );

  /** The dice as players write them, such as "5d20" or "2d6 + 1d8". */
  protected readonly notation = computed(() =>
    this.pools().map(pool => `${pool.values.length}${pool.type}`).join(' + ')
  );

  /** Every die in words, such as "Hope: 9; Fear: 4; d6: 2". */
  protected readonly spokenDice = computed(() =>
    [
      ...this.dualityDice().map(({ label, value }) => `${label}: ${value}`),
      ...this.pools().map(pool => `${pool.type}: ${pool.values.join(', ')}`),
    ].join('; ')
  );
}
