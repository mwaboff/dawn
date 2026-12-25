import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ModalShell } from '../../../../shared/components/modal-shell/modal-shell';

/** Beyond this many numbers a slider is quicker than finding one among the buttons. */
const MAX_BUTTONS = 12;

/** Ids and radio group names must be unique in the document. */
let nextPickerId = 0;

/**
 * Asks how many, for a card whose cost or effect has no fixed number.
 *
 * Render it beside the cards, not inside one. A card changes the text colours its contents inherit,
 * and in the light card theme they would be unreadable on this dark dialog.
 */
@Component({
  selector: 'app-amount-picker',
  imports: [ModalShell],
  templateUrl: './amount-picker.html',
  styleUrls: ['../beta-dialog.css', './amount-picker.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown.enter)': 'onEnter($event)',
  },
})
export class AmountPicker {
  readonly cardName = input.required<string>();
  /** What the card says about the number. Not always its printed words, so not shown as a quote. */
  readonly wording = input.required<string>();
  /** What the character has to choose from, such as "You have 4 Hope". */
  readonly available = input.required<string>();
  readonly max = input.required<number>();
  readonly min = input(1);
  /** The number already chosen when the dialog opens. Moved into range if it falls outside. */
  readonly suggested = input(1);
  /** Says what pressing the main button does, such as "Mark 3 Stress and roll 3d20". */
  readonly confirmLabel = input.required<(amount: number) => string>();

  readonly chosen = output<number>();
  readonly cancelled = output<void>();

  private readonly uid = nextPickerId++;
  protected readonly groupName = `amount-picker-${this.uid}`;
  protected readonly questionId = `amount-picker-question-${this.uid}`;
  protected readonly availableId = `amount-picker-available-${this.uid}`;

  private readonly picked = signal<number | null>(null);
  private readonly confirmButton = viewChild<ElementRef<HTMLButtonElement>>('confirmButton');

  protected readonly amount = computed(() =>
    Math.max(this.min(), Math.min(this.max(), this.picked() ?? this.suggested())),
  );
  protected readonly label = computed(() => this.confirmLabel()(this.amount()));

  private readonly count = computed(() => this.max() - this.min() + 1);
  protected readonly numbers = computed(() =>
    Array.from({ length: this.count() }, (_, index) => this.min() + index),
  );

  protected readonly control = computed<'none' | 'fixed' | 'buttons' | 'slider'>(() => {
    if (this.max() < 1 || this.count() < 1) return 'none';
    if (this.count() === 1) return 'fixed';
    return this.count() <= MAX_BUTTONS ? 'buttons' : 'slider';
  });

  constructor() {
    // The dialog focuses its first control, which is the number. With only one number to choose
    // that would be Cancel, so the main button takes over.
    afterNextRender(() => {
      if (this.control() === 'fixed') this.confirmButton()?.nativeElement.focus();
    });
  }

  /** Splits the buttons into even rows, so twelve make 6 and 6 and seven make 4 and 3. */
  protected columns(perRow: number): number {
    return Math.ceil(this.count() / Math.ceil(this.count() / perRow));
  }

  protected pick(amount: number): void {
    this.picked.set(amount);
  }

  /**
   * Enter on the number confirms it. A held Enter repeats, so without the check the press that
   * opened the dialog would go on to confirm it, from the number or from the main button.
   */
  protected onEnter(event: Event): void {
    if ((event as KeyboardEvent).repeat) event.preventDefault();
    else if (event.target instanceof HTMLInputElement) this.confirm();
  }

  protected confirm(): void {
    this.chosen.emit(this.amount());
  }
}
