import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, viewChild } from '@angular/core';

import { SaveProblem } from '../../../../../../shared/components/save-problem/save-problem';
import { CountdownResponse } from '../../../../../../shared/models/countdown-api.model';
import { CountdownFailure } from '../../../campaign-countdowns.service';

/** One countdown at a glance: what is left, its name, and the button that is pressed most. */
@Component({
  selector: 'app-countdown-chip',
  imports: [SaveProblem],
  templateUrl: './countdown-chip.html',
  styleUrl: './countdown-chip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-now]': 'atZero()', '[class.is-unsaved]': '!!failure()' },
})
export class CountdownChip {
  readonly countdown = input.required<CountdownResponse>();
  readonly failure = input<CountdownFailure>();

  /** The value it should have now. */
  readonly tick = output<number>();
  readonly retry = output<void>();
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

  onTick(): void {
    if (!this.atZero()) this.tick.emit(this.countdown().currentValue - 1);
  }

  onRetry(): void {
    this.retry.emit();
    // The button that was pressed goes away, and the focus with it.
    this.focus();
  }
}
