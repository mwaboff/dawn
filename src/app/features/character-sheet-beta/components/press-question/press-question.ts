import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { ModalShell } from '../../../../shared/components/modal-shell/modal-shell';
import { SinglePress } from '../../directives/single-press.directive';
import { ActionPress, PressChoice } from '../../models/card-action.model';
import { openQuestion } from '../../utils/actions/action-press.utils';
import { amountWording } from '../../utils/actions/action-text.utils';
import { AmountPicker } from '../amount-picker/amount-picker';
import { BenefitPicker } from '../benefit-picker/benefit-picker';

/**
 * Asks what a press still needs before it can be carried out: which benefits, how many, which
 * weapon, or whether a Hit Point may be marked. Render it beside the cards, for the reason
 * `AmountPicker` gives.
 */
@Component({
  selector: 'app-press-question',
  imports: [AmountPicker, BenefitPicker, ConfirmDialog, ModalShell],
  templateUrl: './press-question.html',
  styleUrls: ['../beta-dialog.css', './press-question.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  hostDirectives: [SinglePress],
})
export class PressQuestion {
  readonly press = input.required<ActionPress>();

  /** The press with the answer added. It may have another question. */
  readonly answered = output<ActionPress>();
  readonly cancelled = output<void>();

  protected readonly question = computed(() => openQuestion(this.press()));
  protected readonly wording = computed(() => amountWording(this.press().button.steps));

  protected answer(choice: PressChoice): void {
    const press = this.press();
    this.answered.emit({ ...press, choice: { ...press.choice, ...choice } });
  }
}
