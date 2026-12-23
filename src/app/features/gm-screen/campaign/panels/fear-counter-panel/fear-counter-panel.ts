import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, viewChild } from '@angular/core';

import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { GmScreenContext } from '../../gm-screen-context.service';

/** Daggerheart caps the Fear pool at 12; the backend rejects anything outside 0-12. */
const FEAR_MAX = 12;

@Component({
  selector: 'app-fear-counter-panel',
  templateUrl: './fear-counter-panel.html',
  styleUrl: './fear-counter-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SaveProblem],
})
export class FearCounterPanel {
  private readonly context = inject(GmScreenContext);
  private readonly injector = inject(Injector);

  private readonly less = viewChild<ElementRef<HTMLButtonElement>>('less');
  private readonly more = viewChild<ElementRef<HTMLButtonElement>>('more');

  readonly max = FEAR_MAX;
  readonly fear = this.context.fear;
  readonly saving = this.context.fearSaving;
  readonly failed = this.context.fearFailed;

  /**
   * One entry per point of the pool, true where it is filled. The pips carry the reading at a
   * glance from across the table; the numeral is the precise value.
   */
  readonly pips = computed(() => Array.from({ length: FEAR_MAX }, (_, i) => i < this.fear()));

  adjust(delta: number): void {
    const next = Math.min(FEAR_MAX, Math.max(0, this.fear() + delta));
    if (next !== this.fear()) this.context.setFear(next);
  }

  onRetry(): void {
    this.context.setFear(this.fear());
    this.returnToSteps();
  }

  onDropChange(): void {
    this.context.dropFearChange();
    this.returnToSteps();
  }

  /** The button that was pressed goes away, and the focus with it. */
  private returnToSteps(): void {
    focusAfterRender(() => (this.fear() === FEAR_MAX ? this.less() : this.more()), this.injector);
  }
}
