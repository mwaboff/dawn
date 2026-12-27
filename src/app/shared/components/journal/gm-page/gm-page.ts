import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { JournalNpc } from '../../../models/journal-api.model';
import { characterSheetPath } from '../../../utils/character-routes.utils';
import { JournalSpot } from '../journal-place';
import { PageView, ReadablePage } from '../page-view/page-view';

/** A page with what only a GM has on it. */
@Component({
  selector: 'app-journal-gm-page',
  imports: [PageView, RouterLink],
  templateUrl: './gm-page.html',
  styles: `
    .actions { display: flex; gap: 8px; margin-top: 14px; }
    /* Below a map, or beside its title. */
    .actions--map { grid-column: 1 / -1; margin: 0; padding: 8px 16px; }
    @container journal (min-width: 640px) { .actions--map { grid-area: 1 / 2; padding: 4px 12px; } }
    .btn { --control-min-h: 44px; font-size: .9375rem; }
  `,
  styleUrl: '../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GmPage {
  readonly campaignId = input.required<number>();
  readonly page = input.required<ReadablePage & { readonly npc?: JournalNpc }>();
  readonly pages = input.required<readonly { id: string }[]>();
  readonly partId = input<string>();
  readonly isFailed = input(false);
  /** Where there is a header, "Edit" stands in it instead. */
  readonly hasEditButton = input(false);
  readonly go = output<JournalSpot>();
  readonly edit = output<void>();

  readonly npcPath = computed(() => {
    const npc = this.page().npc;
    return npc && characterSheetPath(npc.sheetId);
  });
}
