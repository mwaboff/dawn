import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { JournalLine, JournalPicture } from '../../../../models/journal-api.model';
import { JournalSpot } from '../../journal-place';
import { LineText } from '../../session/line-text/line-text';

/** What the GM wrote last for everyone, the newest at the end and brightest. */
@Component({
  selector: 'app-journal-last-lines',
  imports: [LineText],
  template: `
    @for (line of lines(); track line.id) {
      <app-journal-line-text [line]="line" [campaignId]="campaignId()" [pages]="pages()" [pictures]="pictures()" (openPage)="go.emit({ kind: 'page', pageId: $event })" />
    }
  `,
  styles: `
    /* A picture leaves room for the lines after it. A tap shows it large. */
    :host { --picture-max-height: 120px; display: grid; gap: 6px; }
    app-journal-line-text:not(:last-child) { color: var(--color-parchment-a70); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'log', 'aria-label': 'Tonight', '[attr.aria-busy]': 'isLive()' },
})
export class LastLines {
  readonly campaignId = input.required<number>();
  readonly lines = input.required<readonly JournalLine[]>();
  /** The pages this reader has, for the links. */
  readonly pages = input.required<readonly { id: string }[]>();
  /** Those in the texts of the lines, for their size. */
  readonly pictures = input.required<readonly JournalPicture[]>();
  readonly go = output<JournalSpot>();

  /** Read out once it is written, not with each letter. */
  protected readonly isLive = computed(() => this.lines().some(({ live }) => live));
}
