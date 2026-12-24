import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { SaveProblem } from '../../../save-problem/save-problem';
import { FightState } from '../../fight-state';

/** The adversaries that were not added or removed, or that nobody knows about. None is sent again from here. */
@Component({
  selector: 'app-run-roster-problems',
  template: `
    @for (problem of fight().rosterChanges.problems(); track problem.change.kind + problem.change.id) {
      <app-save-problem
        [message]="problem.message"
        [retryLabel]="problem.change.state === 'unknown' ? 'Try again to load this fight' : undefined"
        (retry)="fight().load()"
      >
        <button type="button" class="btn btn--secondary btn--sm" (click)="fight().rosterChanges.drop(problem.change)">Dismiss</button>
      </app-save-problem>
    }
  `,
  styles: ':host { display: contents; }',
  imports: [SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunRosterProblems {
  readonly fight = input.required<FightState>();
}
