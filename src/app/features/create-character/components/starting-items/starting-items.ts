import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { STARTING_POTIONS, StartingItem, areStartingItemsChosen } from '../../utils/starting-items.utils';

/** The starting inventory: what every character carries, plus the potion and class item choices. */
@Component({
  selector: 'app-starting-items',
  templateUrl: './starting-items.html',
  styleUrl: './starting-items.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartingItems {
  readonly potion = input<StartingItem | null>(null);
  readonly classItem = input<string | null>(null);
  readonly classItemOptions = input<readonly string[]>([]);

  readonly potionSelected = output<StartingItem>();
  readonly classItemSelected = output<string | null>();

  readonly potions = STARTING_POTIONS;

  /** With no real pair to choose between, taking nothing is a valid answer. */
  readonly canSkipClassItem = computed(() => this.classItemOptions().length === 1);

  readonly missingChoice = computed<string | null>(() => {
    if (areStartingItemsChosen(this.potion(), this.classItem(), this.classItemOptions())) return null;
    const needsClassItem = this.classItem() === null && this.classItemOptions().length > 1;
    if (this.potion() !== null) return 'Choose a class item to continue.';
    return needsClassItem ? 'Choose a potion and a class item to continue.' : 'Choose a potion to continue.';
  });
}
