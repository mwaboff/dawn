import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';

import { JournalTableNote } from '../../../../models/journal-api.model';
import { LoadablePictures } from '../../journal-pictures';

/** What is on the table, as a small picture and in words. It says the same wherever it stands. */
@Component({
  selector: 'app-journal-table-label',
  template: `
    @if (pictures.of(note()); as picture) {
      <img class="picture" [src]="pictures.url(picture, 'small')" alt="" (error)="pictures.drop(picture)" />
    } @else {
      <span class="picture" aria-hidden="true">{{ note().title.charAt(0) }}</span>
    }
    @if (hasWords()) {
      <span class="words"><span class="lead" [class.is-problem]="problem()">{{ problem() || 'On the table' }}</span> <span class="title">{{ note().title }}</span></span>
    }
  `,
  styles: `
    :host { flex: 1; display: flex; align-items: center; gap: 12px; min-width: 0; line-height: 1.3; text-align: left; }
    .picture {
      flex: none;
      display: grid;
      place-items: center;
      width: var(--picture-width, 60px);
      height: var(--picture-height, 42px);
      object-fit: cover;
      object-position: 50% 20%;
      border: 1px solid var(--color-accent-a30);
      border-radius: 3px;
      background: color-mix(in srgb, var(--color-accent) 12%, var(--color-bg-dark));
      font-family: var(--font-display);
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--color-accent-bright);
    }
    .words { min-width: 0; font-size: 1rem; }
    .lead, .title { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lead { font-size: .875rem; color: var(--color-accent-bright); }
    .lead.is-problem { color: var(--color-error-text-on-dark); }
    .title { display: var(--title-display, block); font-weight: 600; color: var(--color-parchment); }
    :host(.is-line) .words { display: flex; gap: 6px; font-size: .9375rem; }
    :host(.is-line) .lead { flex: none; font-size: .9375rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-line]': 'isLine()' },
})
export class TableLabel {
  readonly campaignId = input.required<number>();
  readonly note = input.required<JournalTableNote>();
  readonly hasWords = input(true);
  /** One line of words instead of two. */
  readonly isLine = input(false, { transform: booleanAttribute });
  /** Stands in place of "On the table". */
  readonly problem = input<string>();

  readonly pictures = new LoadablePictures(this.campaignId);
}
