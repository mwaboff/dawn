import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output, signal, viewChild } from '@angular/core';

import { InlineDeleteConfirm } from '../../../../../../shared/components/inline-delete-confirm/inline-delete-confirm';
import { SaveProblem } from '../../../../../../shared/components/save-problem/save-problem';
import {
  COUNTDOWN_LOOP_OPTIONS,
  COUNTDOWN_TYPE_OPTIONS,
  CountdownResponse,
} from '../../../../../../shared/models/countdown-api.model';
import { focusAfterRender } from '../../../../../../shared/utils/focus.utils';
import { CountdownFailure } from '../../../campaign-countdowns.service';

/**
 * All of one countdown: what is left, when it ticks, what happens at zero, and everything that can be
 * done to it. The line about when it ticks saves the GM from looking up the advancement table.
 */
@Component({
  selector: 'app-countdown-details',
  templateUrl: './countdown-details.html',
  styleUrl: './countdown-details.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InlineDeleteConfirm, SaveProblem],
})
export class CountdownDetails {
  readonly countdown = input.required<CountdownResponse>();
  readonly failure = input<CountdownFailure>();

  /** The value it should have now. */
  readonly tick = output<number>();
  readonly retry = output<void>();
  readonly edited = output<void>();
  readonly deleted = output<void>();

  readonly deletePending = signal(false);

  private readonly injector = inject(Injector);
  private readonly down = viewChild<ElementRef<HTMLButtonElement>>('down');

  /** Filled segments render solid, spent segments hollow. */
  readonly segments = computed(() => {
    const { startingValue, currentValue } = this.countdown();
    return Array.from({ length: startingValue }, (_, index) => index < currentValue);
  });

  readonly type = computed(() => COUNTDOWN_TYPE_OPTIONS.find(({ value }) => value === this.countdown().type));

  /** Only shown when the countdown actually loops, so a plain countdown stays uncluttered. */
  readonly loopLabel = computed(() => {
    const { loopBehavior } = this.countdown();
    return loopBehavior === 'NONE' ? '' : COUNTDOWN_LOOP_OPTIONS.find(({ value }) => value === loopBehavior)?.label;
  });

  readonly atZero = computed(() => this.countdown().currentValue === 0);
  readonly atStart = computed(() => this.countdown().currentValue === this.countdown().startingValue);

  /**
   * A decreasing countdown that has decayed past its final loop. Its major event has happened and
   * there is nothing left to tick (Core Rulebook p. 163).
   */
  readonly spent = computed(() => this.countdown().startingValue === 0);

  onRetry(): void {
    this.retry.emit();
    // The button that was pressed is gone, and the focus with it.
    focusAfterRender(() => this.down(), this.injector);
  }

  onTickDown(): void {
    if (!this.atZero()) this.tick.emit(this.countdown().currentValue - 1);
  }

  onTickUp(): void {
    if (!this.atStart()) this.tick.emit(this.countdown().currentValue + 1);
  }

  onRestart(): void {
    if (!this.atStart()) this.tick.emit(this.countdown().startingValue);
  }
}
