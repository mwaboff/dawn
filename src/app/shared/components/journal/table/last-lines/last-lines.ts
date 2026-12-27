import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { JournalLine } from '../../../../models/journal-api.model';
import { JournalSpot } from '../../journal-place';
import { JournalText } from '../../markdown/journal-text/journal-text';

/** What the GM wrote last for everyone, the newest at the end and brightest. */
@Component({
  selector: 'app-journal-last-lines',
  imports: [JournalText],
  template: `
    @for (line of lines(); track line.id) {
      <app-journal-text [text]="line.text" [campaignId]="campaignId()" [pages]="pages()" (openPage)="go.emit({ kind: 'page', pageId: $event })" />
    }
  `,
  styles: `
    :host { display: grid; gap: 6px; }
    app-journal-text:not(:last-child) { color: var(--color-parchment-a70); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'log', 'aria-label': 'Tonight' },
})
export class LastLines {
  readonly campaignId = input.required<number>();
  readonly lines = input.required<readonly JournalLine[]>();
  /** The pages this reader has, for the links. */
  readonly pages = input.required<readonly { id: string }[]>();
  readonly go = output<JournalSpot>();
}
