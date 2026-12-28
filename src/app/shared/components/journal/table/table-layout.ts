import { ElementRef, Signal, computed, effect, inject, untracked } from '@angular/core';

import { ScreenLayout } from '../../../services/screen-layout.service';
import { findPage } from '../journal-contents';
import { JournalLive } from '../journal-live.service';
import { JournalSource, JournalStore } from '../journal-store.service';
import { GameTable } from './game-table.service';
import { KnownTable } from './known-table';
import { TableContents } from './table-contents';

/** From this width, in px, there is room for the table beside what is open. */
const ROOM_FOR_TABLE = 860;

/** What {@link TableLayout} needs to know of the Journal view that it is in. */
export interface ViewForTable {
  readonly campaignId: Signal<number>;
  readonly source: Signal<JournalSource>;
  readonly width: Signal<number>;
  readonly mayWrite: Signal<boolean>;
  readonly isListOpen: Signal<boolean>;
  /** The table is what is open. */
  readonly isTableOpen: Signal<boolean>;
  /** The running session is what is open. */
  readonly isTonightOpen: Signal<boolean>;
  /** The ID of the map that is open as a page. */
  readonly openMapId: Signal<string | null>;
  /** What scrolls. */
  readonly main: Signal<ElementRef<HTMLElement> | undefined>;
}

/** Where the Journal shows what is on the table: for a player beside it, at its foot or on its own, for a GM on a phone above the list and above tonight's session. Make it in a field of the view. */
export class TableLayout {
  private readonly table = inject(GameTable);
  private readonly store = inject(JournalStore);
  private readonly live = inject(JournalLive);
  private readonly isPhone = inject(ScreenLayout).isPhone;

  /** The player themselves, not a GM who looks as they do and has the table in view elsewhere. */
  readonly isPlayer = computed(() => {
    const source = this.view.source();
    return source.role === 'player' && source.as === undefined;
  });
  private readonly hasRoom = computed(() => this.isPlayer() && this.view.width() >= ROOM_FOR_TABLE);
  readonly contents: TableContents;
  private readonly known: KnownTable;

  /** On larger screens the GM has it beside the tabs. */
  readonly hasStrip = computed(() => this.view.mayWrite() && this.isPhone() && (this.view.isListOpen() || this.view.isTonightOpen()));
  /** The column with what goes on at the table, as far as that isn't what is open. */
  readonly hasRail = computed(() => {
    const { lines, fear } = this.contents;
    const hasTable = this.table.shown() !== null && !this.view.isTableOpen();
    const hasLines = lines().length > 0 && !this.view.isTonightOpen();
    return this.hasRoom() && this.store.index() !== null && (hasTable || hasLines || fear() !== undefined);
  });
  /** The same as one line at the foot, where the table is not open anyway. A map that lies on it needs the room more than a line that says so. */
  readonly hasFoot = computed(() => (
    this.isPlayer() && !this.hasRoom() && !this.view.isTableOpen() && this.store.index() !== null && this.table.shown()?.pageId !== this.view.openMapId()));
  /** Without anything on the table there would be no way to the Fear. */
  readonly footFear = computed(() => {
    const index = this.store.index();
    return index && this.table.shown() === null ? index.fear : undefined;
  });

  constructor(private readonly view: ViewForTable) {
    this.contents = new TableContents(view.campaignId, view.source, computed(() => (
      view.source().role === 'player' && (this.hasRoom() || view.isTableOpen()))));
    this.known = new KnownTable(view.campaignId);
    effect(() => {
      const shown = this.table.shown();
      if (!shown || !view.isTableOpen() || !this.isPlayer()) return;
      untracked(() => this.known.add(shown.since));
    });
    let looked: object | null = null;
    effect(() => {
      // Each load is another object, so the page is marked once for each, whatever the lists say afterwards.
      const page = this.contents.page();
      const index = this.store.index();
      if (!page || page === looked || !index || !view.isTableOpen() || !this.isPlayer()) return;
      // On a phone that wakes up, the page can be here before the lists that belong to it.
      if (index.revision !== this.live.revision()) return;
      // The table leaves out what only some have, so with such a thing the page stays new until it is opened.
      const entry = findPage(index, page.id);
      if (!entry?.isNew || entry.forYou !== false) return;
      looked = page;
      untracked(() => this.store.markSeen(page.id));
    });
    let shownBefore = this.table.shown()?.since;
    effect(() => {
      // Something else is on the table, so whoever is looking begins at its top.
      const since = this.table.shown()?.since;
      if (since !== shownBefore && untracked(view.isTableOpen)) view.main()?.nativeElement.scrollTo?.({ top: 0 });
      shownBefore = since;
    });
  }
}
