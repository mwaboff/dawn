import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { JournalDot } from '../journal-dot/journal-dot';

/** One line that leads somewhere: a section, a new page, "Tonight". */
@Component({
  selector: 'app-journal-row',
  imports: [JournalDot],
  templateUrl: './journal-row.html',
  styleUrl: './journal-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JournalRow {
  readonly label = input.required<string>();
  /** Stands below it. */
  readonly detail = input<string>();
  /** A quiet word at the right. */
  readonly note = input<string>();
  readonly isNew = input(false);
  readonly isCurrent = input(false);
  /** Only for a row that opens and closes what is below it. */
  readonly isOpen = input<boolean>();
  readonly chosen = output<void>();
}
