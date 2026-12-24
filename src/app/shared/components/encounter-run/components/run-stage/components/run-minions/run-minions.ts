import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { ResourceTracker } from '../../../../../resource-tracker/resource-tracker';
import { RosterEntry } from '../../../../roster';

export interface CreatureMark {
  readonly id: number;
  readonly marked: number;
}

/** Each Minion of a kind with its number, to say which one is down and to mark the Stress of one. */
@Component({
  selector: 'app-run-minions',
  templateUrl: './run-minions.html',
  styleUrl: './run-minions.css',
  imports: [ResourceTracker],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunMinions {
  readonly entry = input.required<RosterEntry>();
  readonly readonly = input(false);

  readonly hpMarked = output<CreatureMark>();
  readonly stressMarked = output<CreatureMark>();
}
