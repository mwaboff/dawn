import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { JournalTableNote } from '../../../../models/journal-api.model';
import { JOURNAL_TABLE_VIEW, campaignJournalPath } from '../../../../utils/campaign-routes.utils';
import { comingFrom } from '../../journal-link/journal-origin';
import { KnownTable } from '../known-table';
import { TableLabel } from '../table-label/table-label';

/**
 * What is on the table, on a character sheet. It lies over the menu at the top of the app, so that it covers
 * nothing of the sheet and nothing moves when it comes: all of it until the player has opened it or put it away,
 * then only the picture.
 */
@Component({
  selector: 'app-journal-table-bar',
  imports: [RouterLink, TableLabel],
  template: `
    <p class="sr-only" role="status">{{ note() ? 'On the table: ' + note()!.title : '' }}</p>
    @if (note(); as note) {
      <div class="bar" [class.is-small]="isKnown()">
        <a #link class="open" [routerLink]="path()" [queryParams]="place()" [state]="fromSheet" [attr.aria-label]="'On the table: ' + note.title" [attr.title]="isKnown() ? note.title : null" (click)="known.add(note)">
          <app-journal-table-label [campaignId]="campaignId()" [note]="note" [hasWords]="!isKnown()" />
        </a>
        @if (!isKnown()) {
          <button type="button" class="put-away" aria-label="Put away" (click)="known.add(note); link.focus({ preventScroll: true })">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        }
      </div>
    }
  `,
  styleUrl: './table-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableBar {
  readonly campaignId = input.required<number>();
  readonly note = input.required<JournalTableNote | null>();
  /** A GM has the page itself, and no table to look at. */
  readonly isGm = input(false);

  protected readonly known = new KnownTable(this.campaignId);
  protected readonly isKnown = computed(() => {
    const note = this.note();
    return note !== null && this.known.has(note);
  });
  protected readonly fromSheet = comingFrom('Sheet');
  protected readonly path = computed(() => campaignJournalPath(this.campaignId()));
  protected readonly place = computed(() => (this.isGm() ? { page: this.note()?.pageId } : JOURNAL_TABLE_VIEW));
}
