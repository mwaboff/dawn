import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Renderer2,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { ModalShell } from '../../../../shared/components/modal-shell/modal-shell';
import { ActionPress, PressChoice } from '../../models/card-action.model';
import { openQuestion } from '../../utils/actions/action-press.utils';
import { amountWording } from '../../utils/actions/action-text.utils';
import { AmountPicker } from '../amount-picker/amount-picker';
import { BenefitPicker } from '../benefit-picker/benefit-picker';

/** Longer than the gap in a double press, and too short to have read the question. */
const DOUBLE_PRESS_MS = 400;

/**
 * Asks what a press still needs before it can be carried out: which benefits, how many, which
 * weapon, or whether a Hit Point may be marked. Render it beside the cards, for the reason
 * `AmountPicker` gives.
 */
@Component({
  selector: 'app-press-question',
  imports: [AmountPicker, BenefitPicker, ConfirmDialog, ModalShell],
  templateUrl: './press-question.html',
  styleUrl: './press-question.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown.enter)': 'ignoreHeldKey($event)',
  },
})
export class PressQuestion {
  readonly press = input.required<ActionPress>();

  /** The press with the answer added. It may have another question. */
  readonly answered = output<ActionPress>();
  readonly cancelled = output<void>();

  protected readonly question = computed(() => openQuestion(this.press()));
  protected readonly wording = computed(() => amountWording(this.press().button.steps));

  constructor() {
    const openedAt = Date.now();
    // Someone who double-presses a card button lands the second press on this dialog, where it
    // would close it or even confirm it. A click made with the keyboard has no `detail`.
    const ignoreDoublePress = (event: MouseEvent) => {
      if (event.detail === 0 || Date.now() - openedAt > DOUBLE_PRESS_MS) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const host: HTMLElement = inject(ElementRef).nativeElement;
    const renderer = inject(Renderer2);
    // `mousedown` too, or it would take the focus off the dialog.
    const stopListening = ['mousedown', 'click'].map(name =>
      renderer.listen(host, name, ignoreDoublePress, { capture: true }));
    inject(DestroyRef).onDestroy(() => stopListening.forEach(stop => stop()));
  }

  protected answer(choice: PressChoice): void {
    const press = this.press();
    this.answered.emit({ ...press, choice: { ...press.choice, ...choice } });
  }

  /** The Enter that opened the dialog may still be held. It must not answer it as well. */
  protected ignoreHeldKey(event: Event): void {
    if ((event as KeyboardEvent).repeat) event.preventDefault();
  }
}
