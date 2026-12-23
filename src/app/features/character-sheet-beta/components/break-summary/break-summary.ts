import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { BreakSummaryLine } from '../../models/card-action.model';

/** Lists what a rest or a new session changes, and the effects it leaves on. */
@Component({
  selector: 'app-break-summary',
  templateUrl: './break-summary.html',
  styleUrl: './break-summary.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BreakSummary {
  readonly lines = input.required<readonly BreakSummaryLine[]>();
  readonly stillActive = input.required<readonly string[]>();
}
