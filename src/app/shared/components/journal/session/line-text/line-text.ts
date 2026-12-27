import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { JournalLine, JournalPicture } from '../../../../models/journal-api.model';
import { JournalText } from '../../markdown/journal-text/journal-text';

/** The text of one line. While it is written live it says so, and stands there as it is typed: what it will look like comes with the end. */
@Component({
  selector: 'app-journal-line-text',
  imports: [JournalText],
  template: `
    @if (line().live) {
      <p><span class="live">Live</span>{{ line().text }}<i class="caret" aria-hidden="true"></i></p>
    } @else {
      <app-journal-text [text]="line().text" [pictures]="pictures()" [campaignId]="campaignId()" [pages]="pages()" (openPage)="openPage.emit($event)" />
    }
  `,
  styles: `
    :host { display: block; min-width: 0; color: var(--color-parchment); }
    app-journal-text { color: inherit; }
    /* As the text of the Journal, so that nothing moves at the end. */
    p { max-width: 33em; font-size: 1.0625rem; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
    .live { margin-right: 8px; font-size: .9375rem; color: var(--color-accent-bright); }
    .caret { display: inline-block; width: 2px; height: 1.1em; margin-left: 2px; vertical-align: -.2em; background: var(--color-accent-bright); animation: blink 1.1s steps(1) infinite; }
    @keyframes blink { 50% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .caret { animation: none; } }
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
