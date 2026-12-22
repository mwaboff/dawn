import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DICE_TYPES, RollResult } from '../../../../models/dice-roller.model';
import { highestDie } from '../../../../utils/dice-roll.utils';
import { DieShape } from '../die-shape/die-shape';

/**
 * What a roll asked to have explained under its headline number: which die counts, the damage
 * type, that it is a reaction roll, and the dice themselves. Shows nothing for a plain roll.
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

  protected readonly showsDice = computed(() => this.result().showDice || this.result().takeHighest);

  protected readonly highest = computed(() =>
    this.result().takeHighest ? highestDie(this.result().diceResults) : undefined
  );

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

  /** Every die in words, such as "d6: 4, 2; d8: 7". */
  protected readonly spokenDice = computed(() =>
    this.pools().map(pool => `${pool.type}: ${pool.values.join(', ')}`).join('; ')
  );
}
