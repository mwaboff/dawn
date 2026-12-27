import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { GmJournalIndex, GmJournalPage, JournalAudience, JournalNpc } from '../../../models/journal-api.model';
import { characterSheetPath } from '../../../utils/character-routes.utils';
import { AudienceControl } from '../audience/audience-control/audience-control';
import { AudienceLabel } from '../audience/audience-label/audience-label';
import { audienceWords } from '../audience/audience-words';
import { NOT_KNOWN, PartSign, partSign } from '../audience/part-readers';
import { JournalSpot } from '../journal-place';
import { JournalSharing } from '../journal-sharing';
import { PageView, ReadablePage } from '../page-view/page-view';

/** A page with what only a GM has on it: who sees it and each of its parts, and "Edit". */
@Component({
  selector: 'app-journal-gm-page',
  imports: [AudienceControl, AudienceLabel, PageView, RouterLink],
  templateUrl: './gm-page.html',
  styles: `
    .actions { display: flex; gap: 8px; margin-top: 14px; }
    .actions:empty { display: none; }
    .actions app-journal-audience-label { min-height: 44px; }
    .btn { --control-min-h: 44px; font-size: .9375rem; }
    /* Its sign stands in line with the edge of the text, as a frame around it does. */
    .part-control { flex: 0 1 auto; max-width: 62%; margin-right: -9px; }
    .part-control--sign { margin-right: -13px; }
  `,
  styleUrl: '../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GmPage {
  readonly campaignId = input.required<number>();
  /** The page, or what the lists know of it until it is loaded. A character without one has nobody to see it. */
  readonly page = input.required<ReadablePage & { readonly npc?: JournalNpc; readonly audience?: JournalAudience }>();
  /** The same with all that belongs to it, once it is loaded. */
  readonly loaded = input<GmJournalPage | null>(null);
  readonly index = input.required<GmJournalIndex>();
  readonly sharing = input.required<JournalSharing>();
  readonly canShare = input(false);
  readonly partId = input<string>();
  readonly isFailed = input(false);
  /** Where there is a header, "Edit" stands in it instead. */
  readonly hasEditButton = input(false);
  readonly go = output<JournalSpot>();
  readonly edit = output<void>();

  /** The page, if who sees it can be changed here. */
  readonly sharedPage = computed(() => (this.canShare() ? this.loaded() : null));
  readonly pageSign = computed<PartSign | null>(() => {
    const { id, audience } = this.page();
    if (!audience) return null;
    return this.sharing().isInDoubt(id) ? NOT_KNOWN : { readers: audience, words: audienceWords(audience, this.index().players), isOwn: true };
  });
  readonly readable = computed<ReadablePage>(() => {
    const loaded = this.loaded();
    if (!loaded) return this.page();
    const isInDoubt = this.sharing().isInDoubt(loaded.id);
    return {
      ...loaded,
      parts: loaded.parts.map(part => ({ ...part, sign: isInDoubt ? NOT_KNOWN : partSign(loaded.audience, part.audience, this.index().players) })),
    };
  });

  readonly npcPath = computed(() => {
    const npc = this.page().npc;
    return npc && characterSheetPath(npc.sheetId);
  });
}
