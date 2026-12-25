import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output, viewChild } from '@angular/core';

import { costText } from '../../../../../../utils/feature-cost.utils';
import { ignoreHeldEnter, isSecondClick } from '../../../../../../utils/double-click.utils';
import { focusAfterRender } from '../../../../../../utils/focus.utils';
import { RosterEntry } from '../../../../roster';
import { ShownFight } from '../../../../shown-fight';

/** Puts an adversary in the spotlight and says how often it was there in this GM turn. Forbids nothing. */
@Component({
  selector: 'app-run-spotlight',
  templateUrl: './run-spotlight.html',
  styleUrl: './run-spotlight.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunSpotlight {
  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  private readonly injector = inject(Injector);
  private readonly button = viewChild<ElementRef<HTMLElement>>('button');

  readonly fight = input.required<ShownFight>();
  readonly entry = input.required<RosterEntry>();

  /** The last button went with the press on it, because a defeated adversary has none for the next spotlight. */
  readonly buttonsGone = output<void>();

  readonly cost = computed(() => this.fight().spotlightCost(this.entry()));
  readonly label = computed(() => {
    if (this.cost() === 0) return 'Spotlight';
    const fear = this.fight().fear();
    if (fear === undefined) return 'Spotlight (1 Fear)';
    return fear >= this.cost() ? 'Spotlight for 1 Fear' : 'Spotlight, no Fear';
  });
  /** It pays by itself only where the Fear is counted. */
  readonly pays = computed(() => this.cost() > 0 && this.fight().fear() !== undefined);
  /** What comes back with the spotlight, such as "1 Fear", or nothing. */
  readonly returned = computed(() => {
    const cost = this.fight().returnedCost(this.entry());
    return cost ? costText(cost) : '';
  });
  readonly takeBackLabel = computed(() =>
    `Take back the spotlight of ${this.entry().name}${this.returned() ? `, and ${this.returned()}` : ''}`);

  /** The button says the next price as soon as it is pressed, which a double click would pay. */
  onSpotlight(event: MouseEvent): void {
    if (!isSecondClick(event)) this.fight().spotlight(this.entry());
  }

  onTakeBack(): void {
    const isLast = this.entry().spotlightsTaken === 1;
    this.fight().takeBackSpotlight(this.entry());
    // The pressed button goes with the last one.
    if (isLast && this.entry().isDefeated) this.buttonsGone.emit();
    else if (isLast) focusAfterRender(() => this.button(), this.injector);
  }
}
