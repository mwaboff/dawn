import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, viewChild } from '@angular/core';

import { costText } from '../../../../../../utils/feature-cost.utils';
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
  private readonly injector = inject(Injector);
  private readonly button = viewChild<ElementRef<HTMLElement>>('button');

  readonly fight = input.required<ShownFight>();
  readonly entry = input.required<RosterEntry>();

  readonly cost = computed(() => this.fight().spotlightCost(this.entry()));
  readonly label = computed(() => {
    if (this.cost() === 0) return 'Spotlight';
    const fear = this.fight().fear();
    if (fear === undefined) return 'Spotlight (1 Fear)';
    return fear >= this.cost() ? 'Spotlight for 1 Fear' : 'Spotlight, no Fear';
  });
  /** It pays by itself only where the Fear is counted. */
  readonly pays = computed(() => this.cost() > 0 && this.fight().fear() !== undefined);
  readonly takeBackLabel = computed(() => {
    const returned = this.fight().returnedCost(this.entry());
    return `Take back the spotlight of ${this.entry().name}${returned ? `, and ${costText(returned)}` : ''}`;
  });

  onTakeBack(): void {
    const isLast = this.entry().spotlightsTaken === 1;
    this.fight().takeBackSpotlight(this.entry());
    // The pressed button goes with the last one.
    if (isLast) focusAfterRender(() => this.button(), this.injector);
  }
}
