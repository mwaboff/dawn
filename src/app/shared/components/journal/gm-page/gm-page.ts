import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { GmJournalIndex, GmJournalPage, JournalAudience, JournalNpc } from '../../../models/journal-api.model';
import { characterSheetPath } from '../../../utils/character-routes.utils';
import { AudienceControl } from '../audience/audience-control/audience-control';
import { AudienceLabel } from '../audience/audience-label/audience-label';
import { audienceWords } from '../audience/audience-words';
import { PartSign, partSign, signUnless } from '../audience/part-readers';
import { JournalSpot } from '../journal-place';
import { JournalSharing } from '../journal-sharing';
import { PinButton } from '../map/pin-button/pin-button';
import { PinWriting } from '../map/pin-writing';
import { PageView, ReadablePage } from '../page-view/page-view';
import { GmLines } from '../session/gm-lines/gm-lines';
import { JournalSession } from '../session/journal-session';
import { ShowButton } from '../table/show-button/show-button';

/** A page with what only a GM has on it: who sees it and each of its parts, "Show" and "Edit". */
@Component({
  selector: 'app-journal-gm-page',
  imports: [AudienceControl, AudienceLabel, GmLines, PageView, PinButton, RouterLink, ShowButton],
  templateUrl: './gm-page.html',
  styles: `
    .actions { display: flex; gap: 8px; margin-top: 14px; }
    .actions:empty { display: none; }
    /* Below a portrait and the title, or beside the portrait where there is room for that. */
    @container journal (max-width: 859px) { .actions { grid-column: 1 / -1; } }
    @container journal (max-width: 639px) { .actions app-journal-show-button { flex: 1; } }
    @container journal (min-width: 640px) { .is-running .actions { margin: 0; } }
    .actions app-journal-audience-label { min-height: 44px; }
    /* Below a map, or beside its title. */
    .actions--map { margin: 0; padding: 8px 16px; }
    @container journal (min-width: 640px) {
      .actions--map { grid-area: 1 / 2; padding: 4px 12px; }
      /* It stands on the map. */
      app-journal-pin-button { display: none; }
    }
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
  readonly pinWriting = input.required<PinWriting>();
  /** Only for the page of a session. */
  readonly session = input<JournalSession>();
  readonly canShare = input(false);
  readonly partId = input<string>();
  readonly isFailed = input(false);
  /** Where there is a header, "Edit" stands in it instead. */
  readonly hasEditButton = input(false);
  readonly go = output<JournalSpot>();
  readonly edit = output<void>();

  /** The page, if who sees it can be changed here. */
  readonly sharedPage = computed(() => (this.canShare() ? this.loaded() : null));
  /** Who sees the page of a running session follows from its lines. */
  readonly isRunning = computed(() => this.page().session?.running === true);
  readonly pageSign = computed<PartSign | null>(() => {
    const { id, audience } = this.page();
    if (!audience) return null;
    return signUnless(this.sharing().unsure(id), { readers: audience, words: audienceWords(audience, this.index().players), isOwn: true });
  });
  /** Only for a map whose pins can be changed here. */
  readonly writtenPins = computed(() => (this.pinWriting().map()?.id === this.page().id ? this.pinWriting() : null));
  readonly placingWords = computed(() => {
    const placing = this.pinWriting().placing();
    if (!placing) return null;
    return `${hasMouse() ? 'Click' : 'Tap'} the ${placing.pin ? 'new spot' : 'spot'}`;
  });
  readonly readable = computed<ReadablePage>(() => {
    const loaded = this.loaded();
    if (!loaded) return this.page();
    return {
      ...loaded,
      pins: this.writtenPins()?.pins() ?? loaded.pins,
      parts: loaded.parts.map(part => ({
        ...part, sign: signUnless(this.sharing().unsure(loaded.id, part.id), partSign(loaded.audience, part.audience, this.index().players)),
      })),
    };
  });

  readonly npcPath = computed(() => {
    const npc = this.page().npc;
    return npc && characterSheetPath(npc.sheetId);
  });
}

function hasMouse(): boolean {
  return globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? true;
}
