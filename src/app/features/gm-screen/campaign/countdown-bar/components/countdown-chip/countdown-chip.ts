import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, viewChild } from '@angular/core';

import { CountdownResponse } from '../../../../../../shared/models/countdown-api.model';

/** One countdown at a glance: what is left, its name, and the button that is pressed most. */
@Component({
  selector: 'app-countdown-chip',
  templateUrl: './countdown-chip.html',
  styleUrl: './countdown-chip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-now]': 'atZero()', '[class.is-unsaved]': 'isUnsaved()' },
})
export class CountdownChip {
  readonly countdown = input.required<CountdownResponse>();
  /** Its last change didn't reach the server. The bar says so, and offers another try. */
  readonly isUnsaved = input(false);

  /** One less. */
  readonly tick = output<void>();
  /** The GM wants to see all of it. Carries the button that was pressed. */
  readonly opened = output<HTMLElement>();

  private readonly name = viewChild.required<ElementRef<HTMLElement>>('name');

  readonly atZero = computed(() => this.countdown().currentValue === 0);
  readonly value = computed(() => {
    const { currentValue, startingValue } = this.countdown();
    if (startingValue === 0) return 'Done';
    return currentValue === 0 ? 'Now' : `${currentValue}`;
  });

  focus(): void {
    this.name().nativeElement.focus();
  }
}
