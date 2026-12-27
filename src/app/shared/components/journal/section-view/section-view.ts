import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { JournalPicture } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { AnyJournalIndex, JournalEntry, JournalSectionId, entriesOf, sectionById } from '../journal-contents';
import { JournalDot } from '../journal-dot/journal-dot';
import { LoadablePictures } from '../journal-pictures';
import { JournalSpot } from '../journal-place';

/** Everything in one section: cards as soon as one of its things has a picture, otherwise rows. */
@Component({
  selector: 'app-journal-section-view',
  imports: [JournalDot],
  templateUrl: './section-view.html',
  styleUrl: './section-view.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionView {
  private readonly journal = inject(JournalService);

  readonly campaignId = input.required<number>();
  readonly index = input.required<AnyJournalIndex>();
  readonly sectionId = input.required<JournalSectionId>();
  readonly go = output<JournalSpot>();
  readonly openSheet = output<number>();

  readonly pictures = new LoadablePictures();
  readonly section = computed(() => sectionById(this.sectionId()));
  readonly entries = computed(() => entriesOf(this.index(), this.section()));
  readonly hasCards = computed(() => this.section().cards !== undefined && this.entries().some(({ page }) => this.pictures.of(page)));

  /** "5. The flood", but not "5. Session 5". */
  numbered({ title, page }: JournalEntry): string {
    const number = page?.session?.number;
    return number === undefined || title === `Session ${number}` ? title : `${number}. ${title}`;
  }

  pictureUrl(picture: JournalPicture): string {
    return this.journal.pictureUrl(this.campaignId(), picture.id, 'small');
  }

  open({ page, character }: JournalEntry): void {
    if (page) this.go.emit({ kind: 'page', pageId: page.id });
    else if (character) this.openSheet.emit(character.sheetId);
  }
}
