import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { JournalPage, JournalPageRef, JournalPart, JournalPicture } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { characterSheetPath } from '../../../utils/character-routes.utils';
import { describeCharacter, describeSession } from '../journal-contents';
import { LoadablePictures } from '../journal-pictures';
import { JournalSpot } from '../journal-place';
import { JournalText } from '../markdown/journal-text/journal-text';

/**
 * What a reader's page, a GM's page and an entry of the lists have in common. An entry has no `parts`: it
 * stands in, with its title, while the page loads.
 */
export type ReadablePage = JournalPageRef
  & Partial<Pick<JournalPage, 'summary' | 'picture' | 'session' | 'character' | 'forYou' | 'mentionedIn'>>
  & { readonly parts?: readonly (Omit<JournalPart, 'forYou'> & { readonly forYou?: boolean })[] };

/** One page to read. Content inside the tag stands at its end, above "Mentioned in". */
@Component({
  selector: 'app-journal-page-view',
  imports: [JournalText, RouterLink],
  templateUrl: './page-view.html',
  styleUrls: ['./page-view.css', '../journal-link.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageView {
  private readonly journal = inject(JournalService);

  readonly campaignId = input.required<number>();
  readonly page = input.required<ReadablePage>();
  /** The pages this reader has, for the links in the text. */
  readonly pages = input.required<readonly { id: string }[]>();
  /** The part that the reader was led to. It lights up once. */
  readonly partId = input<string>();
  readonly isFailed = input(false);
  readonly go = output<JournalSpot>();

  readonly pictures = new LoadablePictures();
  readonly picture = computed(() => this.pictures.of(this.page()));
  /** An upright picture stands beside the title, a wide one above it. */
  readonly isPortrait = computed(() => {
    const picture = this.picture();
    return picture !== undefined && picture.height > picture.width;
  });
  readonly about = computed(() => {
    const { title, character, session } = this.page();
    if (character) return describeCharacter(character);
    return session ? describeSession(title, session) : '';
  });
  readonly sheetPath = computed(() => {
    const character = this.page().character;
    return character && characterSheetPath(character.sheetId);
  });

  pictureUrl(picture: JournalPicture): string {
    return this.journal.pictureUrl(this.campaignId(), picture.id);
  }
}
