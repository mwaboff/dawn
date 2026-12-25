import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DualityResult, RollResult } from '../../../../models/dice-roller.model';

const OUTCOMES: Readonly<Record<NonNullable<DualityResult['outcome']>, string>> = {
  hope: 'Hope',
  fear: 'Fear',
  crit: 'CRIT!',
};

/** The Chronicle: every roll since the page was opened or it was cleared, the latest on top. */
@Component({
  selector: 'app-roll-history',
  templateUrl: './roll-history.html',
  styleUrl: './roll-history.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RollHistory {
  readonly rolls = input.required<readonly RollResult[]>();
  /** What the latest roll shows as its total while the dice still roll. Its outcome waits until then. */
  readonly spinningTotal = input<number | null>(null);

  readonly cleared = output<void>();

  protected readonly outcomes = OUTCOMES;

  /** The dice that are not Duality Dice, such as "d6:4, d8:7". */
  protected diceText({ diceResults, duality }: RollResult): string {
    const text = diceResults.map(({ type, value }) => `${type}:${value}`).join(', ');
    return text && duality ? `${text} + ` : text;
  }

  protected formatModifier(value: number): string {
    return value >= 0 ? `+${value}` : `${value}`;
  }
}
