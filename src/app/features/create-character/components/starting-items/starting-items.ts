import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { FlowStep, provideFlowStep } from '../../../../shared/models/flow-step.model';
import { STARTING_POTIONS, StartingItem, areStartingItemsChosen } from '../../utils/starting-items.utils';

/** The starting inventory: what every character carries, plus the potion and class item choices. */
@Component({
  selector: 'app-starting-items',
  templateUrl: './starting-items.html',
  styleUrl: './starting-items.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideFlowStep(() => StartingItems)],
})
export class StartingItems implements FlowStep {
  readonly potion = input<StartingItem | null>(null);
  readonly classItem = input<string | null>(null);
  readonly classItemOptions = input<readonly string[]>([]);
  /** `'beta'` draws one sheet panel with a row for each choice. */
  readonly cardFormat = input<'classic' | 'beta'>('classic');

  readonly potionSelected = output<StartingItem>();
  readonly classItemSelected = output<string | null>();

  readonly isBeta = computed(() => this.cardFormat() === 'beta');
  readonly potions = STARTING_POTIONS;

  /** With no real pair to choose between, taking nothing is a valid answer. */
  readonly canSkipClassItem = computed(() => this.classItemOptions().length === 1);

  readonly missing = computed<string | null>(() => {
    if (areStartingItemsChosen(this.potion(), this.classItem(), this.classItemOptions())) return null;
    const needsClassItem = this.classItem() === null && this.classItemOptions().length > 1;
    if (this.potion() !== null) return 'Choose a class item to continue.';
    return needsClassItem ? 'Choose a potion and a class item to continue.' : 'Choose a potion to continue.';
  });
}
