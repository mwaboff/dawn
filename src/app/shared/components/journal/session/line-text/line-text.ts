import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { JournalLine, JournalPicture } from '../../../../models/journal-api.model';
import { JournalText } from '../../markdown/journal-text/journal-text';
import { LiveText } from '../live-text/live-text';

/** The text of one line. While it is written live it says so, and stands there as it is typed. */
@Component({
  selector: 'app-journal-line-text',
  imports: [JournalText, LiveText],
  template: `
    @if (line().live) {
      <app-journal-live-text [text]="line().text" />
    } @else {
      <app-journal-text [text]="line().text" [pictures]="pictures()" [campaignId]="campaignId()" [pages]="pages()" (openPage)="openPage.emit($event)" />
    }
  `,
  styles: `
    :host { display: block; min-width: 0; color: var(--color-parchment); }
    app-journal-text { color: inherit; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineText {
  readonly campaignId = input.required<number>();
  readonly line = input.required<Pick<JournalLine, 'text' | 'live'>>();
  /** The pages this reader has, for the links. */
  readonly pages = input<readonly { id: string }[]>([]);
  /** Those in the texts of its page, for their size. */
  readonly pictures = input<readonly JournalPicture[]>([]);
  readonly openPage = output<string>();
}
