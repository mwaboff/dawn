import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';

import { GmJournalIndex, JournalPageKind } from '../../../../models/journal-api.model';
import { ConfirmDialog } from '../../../confirm-dialog/confirm-dialog';
import { isOnlyPicture, npcsWithoutPage } from '../../journal-contents';
import { LoadablePictures } from '../../journal-pictures';
import { WRITABLE_KINDS } from '../../new-page/new-page';
import { ChosenPicture, PictureWindow } from '../../picture/picture-window/picture-window';
import { PageForm } from '../page-form';

/** What is seldom changed about a page, folded away below its title. */
@Component({
  selector: 'app-journal-page-details',
  imports: [ConfirmDialog, PictureWindow],
  templateUrl: './page-details.html',
  styleUrls: ['./page-details.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDetails {
  readonly campaignId = input.required<number>();
  readonly form = input.required<PageForm>();
  readonly index = input.required<GmJournalIndex>();
  /** Null for a page that the server doesn't have. */
  readonly pageId = input.required<string | null>();
  readonly isSaving = input(false);
  readonly changed = output<Partial<Pick<PageForm, 'kind' | 'summary' | 'picture' | 'sheetId'>>>();
  readonly deleted = output<void>();

  readonly isAsking = signal(false);
  readonly isChoosing = signal(false);
  private readonly opener = viewChild.required<ElementRef<HTMLElement>>('opener');
  readonly pictures = new LoadablePictures(this.campaignId);
  /** The page is its picture, so it can't be without one. */
  readonly isPicture = computed(() => isOnlyPicture(this.form().kind));
  /** Nothing becomes a campaign frame, a picture or a map, and these stay what they are. */
  readonly kinds = WRITABLE_KINDS.filter(({ kind }) => kind !== 'FRAME' && !isOnlyPicture(kind));
  /** A session, for one, stays what it is. */
  readonly canChangeKind = computed(() => this.kinds.some(({ kind }) => kind === this.form().kind));

  /** Those without a page, and the one that is chosen, even if it has left the campaign. */
  readonly npcs = computed(() => {
    const { sheetId } = this.form();
    const free = npcsWithoutPage(this.index(), this.pageId());
    if (sheetId === undefined || free.some(npc => npc.sheetId === sheetId)) return free;
    const name = this.index().npcs.find(npc => npc.sheetId === sheetId)?.name ?? 'Not in this campaign any more';
    return [{ sheetId, name }, ...free];
  });

  changePicture({ picture }: ChosenPicture): void {
    this.isChoosing.set(false);
    this.changed.emit({ picture });
  }

  removePicture(): void {
    this.changed.emit({ picture: undefined });
    // Its own button is gone.
    this.opener().nativeElement.focus();
  }

  changeKind(value: string): void {
    this.changed.emit({ kind: value as JournalPageKind });
  }

  changeSheet(value: string): void {
    this.changed.emit({ sheetId: value ? Number(value) : undefined });
  }
}
