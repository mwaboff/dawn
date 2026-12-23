import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DieShape } from '../../../../../../shared/components/dice-roller/components/die-shape/die-shape';
import { RollOption, RollOptionsDirective } from '../../../../../../shared/components/roll-options/roll-options.directive';
import { AdvantageState, DiceType } from '../../../../../../shared/models/dice-roller.model';
import { ActionButton } from '../../../../models/card-action.model';
import { ReasonTip } from '../reason-tip/reason-tip';

/**
 * A second press this soon is taken for an accident. It would pay the cost again, and undoing that
 * means finding the track at the top of the sheet. Someone who means it sees the first press counted
 * and presses again.
 */
const DOUBLE_PRESS_MS = 400;

/**
 * One button on a card, which the API calls a chip (`rendersChip`). A button that rolls shows its
 * die, and is tinted to stand out from costs.
 */
@Component({
  selector: 'app-action-chip',
  imports: [DieShape, ReasonTip, RollOptionsDirective],
  templateUrl: './action-chip.html',
  styleUrl: './action-chip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActionChip {
  readonly button = input.required<ActionButton>();
  /** Null when it rolls nothing. */
  readonly die = input.required<DiceType | null>();

  /** With what was picked from the Advantage menu, if it was used. */
  readonly pressed = output<AdvantageState | undefined>();

  private lastPressAt = 0;

  protected press(option: RollOption = 'normal'): void {
    if (this.button().blocked || Date.now() - this.lastPressAt < DOUBLE_PRESS_MS) return;
    this.lastPressAt = Date.now();
    this.pressed.emit(option === 'normal' ? undefined : option);
  }
}
