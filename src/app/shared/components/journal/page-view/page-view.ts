import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { JournalAudience, JournalPage, JournalPageRef, JournalPart } from '../../../models/journal-api.model';
import { characterSheetPath } from '../../../utils/character-routes.utils';
import { AudienceLabel } from '../audience/audience-label/audience-label';
import { PartSign } from '../audience/part-readers';
import { describeCharacter, describeSession } from '../journal-contents';
import { JournalSpot } from '../journal-place';
import { ReadablePin } from '../map/map-pin';
import { MapView } from '../map/map-view/map-view';
import { PinWriting } from '../map/pin-writing';
import { JournalText } from '../markdown/journal-text/journal-text';
import { ShownPicture } from '../picture/shown-picture';

/** `sign` only for a GM, `forYou` only for a player. */
export type ReadablePart = Omit<JournalPart, 'forYou'> & { readonly forYou?: boolean; readonly sign?: PartSign };

/**
 * What a reader's page, a GM's page and an entry of the lists have in common. An entry has no `parts`: it
 * stands in, with its title, while the page loads.
 */
export type ReadablePage = JournalPageRef
  & Partial<Pick<JournalPage, 'summary' | 'picture' | 'pictures' | 'session' | 'character' | 'forYou' | 'mentionedIn'>>
  & { readonly parts?: readonly ReadablePart[]; readonly pins?: readonly ReadablePin[]; readonly audience?: JournalAudience };

/** One page to read. Content inside the tag stands at its end, above "Mentioned in"; `page-actions` under the title. */
@Component({
  selector: 'app-journal-page-view',
  imports: [AudienceLabel, JournalText, MapView, NgTemplateOutlet, RouterLink, ShownPicture],
  templateUrl: './page-view.html',
  styleUrls: ['./page-view.css', '../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-map]': 'isMap()' },
})
export class PageView {
  readonly campaignId = input.required<number>();
  readonly page = input.required<ReadablePage>();
  /** The pages this reader has, for the links in the text. */
  readonly pages = input.required<readonly { id: string }[]>();
  /** The part that the reader was led to. It lights up once. */
  readonly partId = input<string>();
  readonly isFailed = input(false);
  readonly canOpenSheets = input(true);
  /** Stands at the right of each part's heading, in place of its sign, and is given the part. */
  readonly partControl = input<TemplateRef<{ $implicit: ReadablePart }>>();
  /** On a map. Off where a GM sees the page as somebody else does. */
  readonly canPoint = input(true);
  /** On a map, for a GM who may change its pins. */
  readonly pinWriting = input<PinWriting | null>(null);
  /** Stands in place of the title, while there is something to do on the page. */
  readonly heading = input<string | null>(null);
  readonly go = output<JournalSpot>();

  /** The page is a picture and nothing else, so all of it is shown. */
  readonly isPicture = computed(() => this.page().kind === 'PICTURE');
  readonly isMap = computed(() => this.page().kind === 'MAP');
  /** An upright picture stands beside the title, a wide one above it. */
  readonly isPortrait = computed(() => {
    const { picture } = this.page();
    return picture !== undefined && picture.height > picture.width && !this.isPicture() && !this.isMap();
  });
  readonly about = computed(() => {
    const { title, character, session } = this.page();
    if (character) return describeCharacter(character);
    return session ? describeSession(title, session) : '';
  });
  readonly sheetPath = computed(() => {
    const character = this.page().character;
    return character && this.canOpenSheets() && characterSheetPath(character.sheetId);
  });
}
