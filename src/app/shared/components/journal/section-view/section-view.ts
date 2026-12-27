import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AudienceMark } from '../audience/audience-mark';
import { Unsure } from '../audience/part-readers';
import { AnyJournalIndex, JournalEntry, JournalSectionId, entriesOf, playersOf, sectionById } from '../journal-contents';
import { JournalDot } from '../journal-dot/journal-dot';
import { LoadablePictures } from '../journal-pictures';
import { JournalSpot } from '../journal-place';

/** Everything in one section: cards as soon as one of its things has a picture, otherwise rows. Content inside the tag stands beside the title. */
@Component({
  selector: 'app-journal-section-view',
  imports: [AudienceMark, JournalDot],
  templateUrl: './section-view.html',
  styleUrl: './section-view.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionView {
  readonly campaignId = input.required<number>();
  readonly index = input.required<AnyJournalIndex>();
  readonly sectionId = input.required<JournalSectionId>();
  /** The pages of which it isn't sure who sees them. */
  readonly unsure = input<ReadonlyMap<string, Unsure>>(new Map());
  /** Without it a character that has no page is only a name. */
  readonly canOpenSheets = input(true);
  readonly go = output<JournalSpot>();
  readonly openSheet = output<number>();

  readonly pictures = new LoadablePictures(this.campaignId);
  readonly players = computed(() => playersOf(this.index()));
  readonly section = computed(() => sectionById(this.sectionId()));
  readonly entries = computed(() => entriesOf(this.index(), this.section()));
  readonly hasCards = computed(() => this.section().cards !== undefined && this.entries().some(({ page }) => this.pictures.of(page)));

  /** "5. The flood", but not "5. Session 5". */
  numbered({ title, page }: JournalEntry): string {
    const number = page?.session?.number;
    return number === undefined || title === `Session ${number}` ? title : `${number}. ${title}`;
  }

  open({ page, character }: JournalEntry): void {
    if (page) this.go.emit({ kind: 'page', pageId: page.id });
    else if (character) this.openSheet.emit(character.sheetId);
  }
}
