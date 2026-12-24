import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import {
  ADJUSTMENT_DELTAS, BattleBudget, BattlePointAdjustments, suggestedBudget,
} from '../../../../../shared/utils/battle-points.utils';
import { Difficulty, MAX_PARTY_SIZE } from '../../encounter-draft';
import { QuantityStepper } from '../../../../../shared/components/quantity-stepper/quantity-stepper';

const DIFFICULTIES: readonly { value: Difficulty; label: string }[] = [
  { value: 'easier', label: 'Easier' },
  { value: 'normal', label: 'Normal' },
  { value: 'harder', label: 'Harder' },
];

const REASONS: Record<keyof BattlePointAdjustments, string> = {
  easier: 'You chose Easier',
  harder: 'You chose Harder',
  bonusDamage: 'Every hit deals 1d4 more',
  lowerTier: 'An adversary from a lower tier',
  twoPlusSolos: 'Automatic: two or more Solos in one fight',
  noElites: 'Automatic: no Bruiser, Horde, Leader or Solo',
};

/** What decides how many points a fight may cost, with a line for everything that changes the number. */
@Component({
  selector: 'app-fight-settings',
  templateUrl: './fight-settings.html',
  styleUrl: './fight-settings.css',
  imports: [QuantityStepper],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FightSettings {
  readonly partySize = input.required<number>();
  readonly budget = input.required<BattleBudget>();

  readonly partySizeStepped = output<1 | -1>();
  readonly difficultyChosen = output<Difficulty>();
  readonly toggled = output<'bonusDamage' | 'lowerTier'>();

  readonly maxPartySize = MAX_PARTY_SIZE;
  readonly difficulties = DIFFICULTIES;
  readonly adjustments = computed(() => this.budget().adjustments);
  readonly base = computed(() => suggestedBudget(this.partySize()));
  readonly reasons = computed(() => (Object.keys(REASONS) as (keyof BattlePointAdjustments)[])
    .filter(key => this.adjustments()[key])
    .map(key => ({ text: REASONS[key], points: signed(ADJUSTMENT_DELTAS[key]) })));

  /** An encounter saved earlier can be both easier and harder. Then both show as chosen. */
  isChosen(difficulty: Difficulty): boolean {
    const { easier, harder } = this.adjustments();
    return difficulty === 'normal' ? !easier && !harder : !!this.adjustments()[difficulty];
  }
}

function signed(points: number): string {
  return points < 0 ? `−${-points}` : `+${points}`;
}
