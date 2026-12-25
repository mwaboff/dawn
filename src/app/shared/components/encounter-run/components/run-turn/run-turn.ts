import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { ShownFight } from '../../shown-fight';

/** Ends the GM turn, and says how many have acted in it. Until the next spotlight, the same button takes that back. */
@Component({
  selector: 'app-run-turn',
  templateUrl: './run-turn.html',
  styleUrl: './run-turn.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunTurn {
  protected readonly ignoreHeldEnter = ignoreHeldEnter;

  readonly fight = input.required<ShownFight>();

  readonly acted = computed(() => this.fight().actedCount());

  onClick(event: MouseEvent): void {
    const isSecond = isSecondClick(event);
    if (this.acted() > 0) this.fight().endTurn();
    // A double click only ends it.
    else if (this.fight().canTakeBackEnd() && !isSecond) this.fight().takeBackEnd();
  }
}
