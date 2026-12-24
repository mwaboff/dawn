import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { ResourceTracker } from '../../../../../resource-tracker/resource-tracker';
import { RosterEntry } from '../../../../roster';
import { ShownFight } from '../../../../shown-fight';

/** Each Minion of a kind with its number, to say which one is down and to mark the Stress of one. */
@Component({
  selector: 'app-run-minions',
  templateUrl: './run-minions.html',
  styleUrl: './run-minions.css',
  imports: [ResourceTracker],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunMinions {
  readonly fight = input.required<ShownFight>();
  readonly entry = input.required<RosterEntry>();
}
