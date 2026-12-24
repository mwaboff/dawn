import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** A number with − and + around it. The host decides what one step is. */
@Component({
  selector: 'app-quantity-stepper',
  templateUrl: './quantity-stepper.html',
  styleUrl: './quantity-stepper.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuantityStepper {
  readonly value = input.required<number>();
  /** What a screen reader says for the buttons. */
  readonly lessLabel = input.required<string>();
  readonly moreLabel = input.required<string>();
  readonly canLess = input(true);
  readonly canMore = input(true);

  readonly less = output<void>();
  readonly more = output<void>();
}
