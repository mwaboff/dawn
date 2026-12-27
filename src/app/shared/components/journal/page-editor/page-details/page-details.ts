import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { GmJournalIndex, JournalPageKind } from '../../../../models/journal-api.model';
import { ConfirmDialog } from '../../../confirm-dialog/confirm-dialog';
import { npcsWithoutPage } from '../../journal-contents';
import { WRITABLE_KINDS } from '../../new-page/new-page';
import { PageForm } from '../page-form';

/** What is seldom changed about a page, folded away below its title. */
@Component({
  selector: 'app-journal-page-details',
  imports: [ConfirmDialog],
  templateUrl: './page-details.html',
  styleUrls: ['./page-details.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDetails {
  readonly form = input.required<PageForm>();
  readonly index = input.required<GmJournalIndex>();
  /** Null for a page that the server doesn't have. */
  readonly pageId = input.required<string | null>();
  readonly changed = output<Partial<Pick<PageForm, 'kind' | 'summary' | 'sheetId'>>>();
  readonly deleted = output<void>();

  readonly isAsking = signal(false);
  readonly kinds = WRITABLE_KINDS;
  /** A session, for one, stays what it is. */
  readonly canChangeKind = computed(() => this.kinds.some(({ kind }) => kind === this.form().kind));
  /** The page of a character who is in the campaign stays for as long as they are. */
  readonly canDelete = computed(() => this.pageId() !== null && !(this.form().kind === 'CHARACTER' && this.form().sheetId !== undefined));

  /** Those without a page, and the one that is chosen, even if it has left the campaign. */
  readonly npcs = computed(() => {
    const { sheetId } = this.form();
    const free = npcsWithoutPage(this.index(), this.pageId());
    if (sheetId === undefined || free.some(npc => npc.sheetId === sheetId)) return free;
    const name = this.index().npcs.find(npc => npc.sheetId === sheetId)?.name ?? 'Not in this campaign any more';
    return [{ sheetId, name }, ...free];
  });

  changeKind(value: string): void {
    this.changed.emit({ kind: value as JournalPageKind });
  }

  changeSheet(value: string): void {
    this.changed.emit({ sheetId: value ? Number(value) : undefined });
  }
}
