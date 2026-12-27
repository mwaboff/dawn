import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, TemplateRef, afterRenderEffect, computed, effect, inject, input,
  linkedSignal, model, output, untracked, viewChild,
} from '@angular/core';
import { Router } from '@angular/router';

import { GmJournalIndex, JournalPlayer } from '../../../models/journal-api.model';
import { ScreenLayout } from '../../../services/screen-layout.service';
import { characterSheetPath } from '../../../utils/character-routes.utils';
import { leaveForgottenEntry } from '../../../utils/close-on-back.utils';
import { hostWidth } from '../../../utils/host-width.utils';
import { SaveProblem } from '../../save-problem/save-problem';
import { FrameBuilder } from '../frame-builder/frame-builder';
import { GmPage } from '../gm-page/gm-page';
import { WRITABLE_KINDS, entriesOf, findPage, isGmIndex, isGmPage, isOnlyPicture, runningSession, sectionById } from '../journal-contents';
import { JournalList } from '../journal-list/journal-list';
import { JournalLive } from '../journal-live.service';
import { JOURNAL_START, JournalNotice, JournalPlace, JournalSpot, JournalStep, JournalWay, isList, isSamePlace } from '../journal-place';
import { JournalSearch } from '../journal-search/journal-search';
import { JournalSearchState } from '../journal-search/journal-search-state';
import { JournalSharing } from '../journal-sharing';
import { JournalSource, JournalStore } from '../journal-store.service';
import { JournalWriting } from '../journal-writing';
import { PinWriting } from '../map/pin-writing';
import { MoreMenu } from '../more-menu/more-menu';
import { NewPage, PageStart } from '../new-page/new-page';
import { PageEditor } from '../page-editor/page-editor';
import { PageView, ReadablePage } from '../page-view/page-view';
import { PictureWindow } from '../picture/picture-window/picture-window';
import { JournalSeeAs } from '../see-as/journal-see-as';
import { SeeAsBar } from '../see-as/see-as-bar';
import { SectionView } from '../section-view/section-view';
import { JournalSession } from '../session/journal-session';
import { LineField } from '../session/line-field/line-field';
import { ReadLines } from '../session/read-lines/read-lines';
import { SessionNotices } from '../session/session-notices/session-notices';
import { SharingMessageLine } from '../sharing-message/sharing-message';
import { StartView } from '../start-view/start-view';
import { FearSharing } from '../table/fear-sharing';
import { GameTable } from '../table/game-table.service';
import { KnownTable } from '../table/known-table';
import { PlayerFear } from '../table/player-fear/player-fear';
import { TableContents } from '../table/table-contents';
import { TableLabel } from '../table/table-label/table-label';
import { TableRail } from '../table/table-rail/table-rail';
import { TableStrip } from '../table/table-strip/table-strip';
import { TableView } from '../table/table-view/table-view';
import { UnsavedDrafts } from '../unsaved-drafts/unsaved-drafts';

/** From this width, in px, the list stands beside what is open. The style sheets ask for it as `journal`. */
const ROOM_FOR_LIST = 640;
/** From this width there is room for the table on the other side as well. */
const ROOM_FOR_TABLE = 860;

const NOTES: JournalSpot = { kind: 'notes' };

const NOTICES: Record<JournalNotice, string> = {
  takenBack: 'Your GM took this back.',
  notInJournal: 'This page isn’t in your Journal.',
  deleted: 'This page was deleted.',
};

/** What the Journal needs of a phone's screen: `top` the rows above it, `all` the tab bar as well. */
export type JournalCovers = 'none' | 'top' | 'all';

/** The GM's session notes. They belong to the host, and are there even if the Journal can't be loaded. */
export interface JournalNotes {
  readonly content: TemplateRef<unknown>;
  readonly isEmpty: boolean;
  /** Stands beside their name in the list, such as "not saved". */
  readonly mark?: string;
}

/**
 * The Journal of a campaign: a list, and beside it one thing that is open. Without the room it is one or the
 * other. It fills its host's box and scrolls inside.
 *
 * The host provides a {@link JournalLive}, which it starts, and a {@link GameTable}. The view has a {@link JournalStore} and a search of its
 * own, so a second one can show the same Journal as somebody else sees it.
 */
@Component({
  selector: 'app-journal-view',
  imports: [
    FrameBuilder, GmPage, JournalList, JournalSearch, LineField, MoreMenu, NewPage, NgTemplateOutlet, PageEditor, PageView, PictureWindow, PlayerFear, ReadLines, SaveProblem,
    SectionView, SeeAsBar, SessionNotices, SharingMessageLine, StartView, TableLabel, TableRail, TableStrip, TableView, UnsavedDrafts,
  ],
  templateUrl: './journal-view.html',
  styleUrls: ['./journal-view.css', '../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [JournalStore, JournalSearchState],
})
export class JournalView {
  readonly store = inject(JournalStore);
  readonly search = inject(JournalSearchState);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly live = inject(JournalLive);
  readonly table = inject(GameTable);
  private readonly isPhone = inject(ScreenLayout).isPhone;
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly campaignId = input.required<number>();
  readonly source = input.required<JournalSource>();
  /** Where the user is. A host that has an address for it binds both ways, any other leaves it alone. */
  readonly way = model<JournalWay>(JOURNAL_START);
  /** The name of what lies before the Journal, if it is a page of its own. */
  readonly outside = input<string | null>(null);
  /** What is said about a page that this reader doesn't have, for a GM who looks at a player's Journal. */
  readonly notInJournal = input<string>();
  /** Without them the list has no row for them. */
  readonly notes = input<JournalNotes>();
  /** The user goes back to what lies before the Journal. */
  readonly left = output<void>();
  readonly covers = output<JournalCovers>();

  private readonly main = viewChild<ElementRef<HTMLElement>>('main');
  private readonly newButton = viewChild(NewPage);
  private readonly finder = viewChild(JournalSearch);
  private readonly width = hostWidth();
  readonly isWide = computed(() => this.width() >= ROOM_FOR_LIST);
  readonly isGm = computed(() => this.source().role === 'gm');
  /** A GM looks at what a player is sent. */
  readonly isAsPlayer = computed(() => {
    const source = this.source();
    return source.role === 'player' && source.as !== undefined;
  });
  /** The sheet would be the GM's own view of it, away from what the player sees. */
  readonly canOpenSheets = computed(() => !this.isAsPlayer());
  readonly isEmpty = computed(() => this.store.index()?.pages.length === 0);
  /** What a GM was sent last. It outlives a Journal that closes, because the editor does. */
  readonly gmIndex = linkedSignal<GmJournalIndex | null, GmJournalIndex | null>({
    source: () => {
      const index = this.store.index();
      return isGmIndex(index) ? index : null;
    },
    computation: (index, before) => index ?? before?.value ?? null,
  });
  /** As a page of its own the Journal is for reading, and so is that of an ended campaign. */
  readonly mayWrite = computed(() => this.isGm() && this.outside() === null && this.gmIndex()?.isEnded === false);

  readonly place: JournalPlace = new JournalPlace(this.way, {
    index: this.store.index,
    outside: this.outside,
    isSearching: this.search.isSearching,
    leave: () => this.left.emit(),
    // Something else can have the place, such as the editor. Then it is as it was before that.
    scrolled: () => this.main()?.nativeElement.scrollTop ?? this.place.at().scroll ?? 0,
  });
  readonly sharing = new JournalSharing(this.campaignId, this.gmIndex, this.place);
  readonly writing = new JournalWriting(this.campaignId, this.mayWrite, this.isWide, this.place, this.sharing);
  readonly seeAs = new JournalSeeAs(this.gmIndex, this.place, this.sharing);
  /** Not where a GM only reads. */
  readonly fearSharing = inject(FearSharing, { optional: true });
  /** The player themselves, not a GM who looks as they do and has the table in view elsewhere. */
  readonly isPlayer = computed(() => {
    const source = this.source();
    return source.role === 'player' && source.as === undefined;
  });
  private readonly hasRoomForTable = computed(() => this.isPlayer() && this.width() >= ROOM_FOR_TABLE);
  readonly tableContents = new TableContents(this.campaignId, this.source, computed(() => !this.isGm() && (this.hasRoomForTable() || this.place.at().kind === 'table')));
  private readonly knownTable = new KnownTable(this.campaignId);
  /** The one that is open without a page. */
  readonly character = computed(() => {
    const at = this.place.at();
    return at.kind === 'character' ? this.store.index()?.characters.find(({ sheetId }) => sheetId === at.sheetId) ?? null : null;
  });
  /** Where the user is. A character may have a page by now. */
  private readonly spot = computed<JournalSpot>(() => {
    const pageId = this.character()?.pageId;
    return pageId ? { kind: 'page', pageId } : this.place.at();
  });
  /** Beside the list the GM's start is not a screen: it is what they most likely need. */
  private readonly opensFirst = computed<JournalSpot | null>(() => {
    if (!this.isGm() || !this.isWide()) return null;
    const index = this.store.index();
    const tonight = index && runningSession(index);
    if (tonight) return { kind: 'page', pageId: tonight.id };
    const notes = this.notes();
    const isKnown = index !== null || this.store.isClosed() || this.store.failed() !== null;
    return notes && isKnown && !(this.isEmpty() && notes.isEmpty) ? NOTES : null;
  });
  /** What is open. Notes that opened by themselves stay, whatever changes: the GM may be typing in them. */
  readonly open = linkedSignal<{ at: JournalSpot; first: JournalSpot | null; isWide: boolean }, JournalSpot>({
    source: () => ({ at: this.spot(), first: this.opensFirst(), isWide: this.isWide() }),
    computation: ({ at, first, isWide }, previous) => {
      if (isWide && previous?.value === NOTES && isSamePlace(previous.source.at, at)) return NOTES;
      return isList(at) && first ? first : at;
    },
  });

  /** The page that is open, or what the lists know of it until it is loaded. */
  readonly page = computed<ReadablePage | undefined>(() => {
    const open = this.open();
    const index = this.store.index();
    const loaded = this.store.page();
    if (open.kind !== 'page' || !index) return undefined;
    return loaded?.id === open.pageId ? loaded : findPage(index, open.pageId);
  });

  /** A map is open, or on the table that is. It takes all the room there is, also that of the list. */
  readonly isMap = computed(() => (this.isTableOpen() ? this.tableContents.page() : this.page())?.kind === 'MAP');

  readonly gmPage = this.store.gmPage;

  readonly pins = new PinWriting(this.campaignId, this.gmPage, this.gmIndex, this.mayWrite, this.place, this.sharing);
  /** The session that a player reads. */
  readonly readSession = computed(() => {
    const page = this.store.page();
    return page?.session && !isGmPage(page) && page.id === this.page()?.id ? page : null;
  });
  readonly session = new JournalSession({
    campaignId: this.campaignId, mayWrite: this.mayWrite, index: this.gmIndex, isWide: this.isWide, place: this.place, sharing: this.sharing, writing: this.writing,
    page: computed(() => (this.writing.page() || this.seeAs.player() || this.page()?.id !== this.gmPage()?.id ? null : this.gmPage())),
  });

  readonly canEdit = computed(() => this.mayWrite() && (this.open().kind === 'character' ? this.character() !== null : this.gmPage() !== null));
  /** What "New" in the open section makes. */
  readonly kindToAdd = computed(() => {
    const open = this.open();
    if (!this.mayWrite() || open.kind !== 'section') return null;
    const { kind } = sectionById(open.section);
    return WRITABLE_KINDS.some(writable => writable.kind === kind) ? kind : null;
  });

  private readonly isPlaceGone = computed(() => {
    const at = this.place.at();
    const index = this.store.index();
    // A GM has the page that is shown, with all that is on it.
    if (at.kind === 'table') return this.isGm();
    if (at.kind === 'character') return index !== null && (this.character() === null || !this.mayWrite());
    return at.kind === 'section' && index !== null && entriesOf(index, sectionById(at.section)).length === 0;
  });

  /** The list, with or without a search in it. */
  readonly isListOpen = computed(() => isList(this.open()));
  readonly isTableOpen = computed(() => this.open().kind === 'table');
  /** On larger screens the GM has it beside the tabs. */
  readonly hasTableStrip = computed(() => this.mayWrite() && this.isPhone() && (this.isListOpen() || this.session.tonight() !== null));
  /** The column with what goes on at the table. */
  readonly hasTableRail = computed(() => {
    const { lines, fear } = this.tableContents;
    const hasAny = (this.table.shown() !== null && !this.isTableOpen()) || lines().length > 0 || fear() !== undefined;
    return this.hasRoomForTable() && this.store.index() !== null && hasAny;
  });
  /** The same as one line at the foot, where the table is not open anyway. */
  readonly hasTableFoot = computed(() => this.isPlayer() && !this.hasRoomForTable() && !this.isTableOpen() && this.store.index() !== null);
  /** Without anything on the table there would be no way to the Fear. */
  readonly footFear = computed(() => {
    const index = this.store.index();
    return index && this.table.shown() === null ? index.fear : undefined;
  });
  /** A player's own screen on a phone has the field behind a button in its header. */
  readonly hasSearchButton = computed(() =>
    !this.isWide() && !this.isGm() && this.isListOpen() && this.place.backLabel() !== null && this.isEmpty() === false);

  readonly notice = computed(() => {
    const notice = this.place.notice();
    return (notice === 'notInJournal' && this.notInJournal()) || (notice && NOTICES[notice]);
  });
  /** On the GM screen its own line says so, unless the Journal covers that. */
  readonly hasNoConnection = computed(() => {
    // The line about who sees the page says as much.
    if (this.sharing.message()?.stays === 'notKnown') return false;
    const isSaidAbove = this.isGm() && this.outside() === null && (this.isWide() || this.isListOpen());
    return !isSaidAbove && this.live.connection() === 'failing';
  });

  /** What the GM has beside the list without having gone there. */
  private openedFirst: JournalSpot | null = null;
  private arrivedIn: HTMLElement | undefined;
  private arrivedAt: JournalStep | undefined;
  private isSettled = false;

  constructor() {
    leaveForgottenEntry();
    effect(() => {
      const [campaignId, source] = [this.campaignId(), this.source()];
      untracked(() => {
        this.store.use(campaignId, source);
        this.search.close();
      });
    });
    effect(() => {
      // What was said about a page that went gives way to what is being looked for.
      if (this.search.words()) untracked(() => this.place.notice.set(null));
    });
    effect(() => {
      const open = this.open();
      untracked(() => this.store.open(open.kind === 'page' ? open.pageId : null));
    });
    effect(() => {
      const missing = this.store.missing();
      // What is being written stays on screen, whatever happened to its page.
      if (!missing || this.writing.page()) return;
      untracked(() => {
        if (this.isGm()) this.place.startOver('deleted');
        else this.place.startOver(missing.wasThere ? 'takenBack' : 'notInJournal');
      });
    });
    effect(() => {
      const isNothingHere = (this.store.isClosed() && this.place.at().kind !== 'notes') || this.isPlaceGone();
      if (isNothingHere && !this.writing.page() && !isList(this.place.at())) untracked(() => this.place.startOver());
    });
    effect(() => {
      // Going somewhere would close the editor.
      if (!this.writing.page()) this.keepOpen(this.isWide(), this.open());
    });
    effect(() => {
      if (this.isWide()) this.covers.emit('none');
      else if (this.seeAs.player()) this.covers.emit('top');
      else if (this.writing.page()) this.covers.emit('all');
      else this.covers.emit(this.isListOpen() ? 'none' : 'top');
    });
    effect(() => {
      if (this.isGm()) untracked(() => this.fearSharing?.follow(this.store));
    });
    effect(() => {
      const shown = this.table.shown();
      if (!shown || !this.isTableOpen() || !this.isPlayer()) return;
      untracked(() => this.knownTable.add(shown));
    });
    let shownBefore = this.table.shown()?.since;
    effect(() => {
      // Something else is on the table, so whoever is looking begins at its top.
      const since = this.table.shown()?.since;
      if (since !== shownBefore && untracked(this.isTableOpen)) this.main()?.nativeElement.scrollTo?.({ top: 0 });
      shownBefore = since;
    });
    afterRenderEffect(() => {
      const at = this.place.at();
      const main = this.main()?.nativeElement;
      const isThere = this.store.index() !== null && (this.open().kind !== 'page' || this.page()?.parts !== undefined);
      if (main) untracked(() => this.arrive(main, at, isThere));
    });
  }

  /** For a host that leads here from elsewhere on its screen. */
  openPage(pageId: string): void {
    const page: JournalSpot = { kind: 'page', pageId };
    if (!isSamePlace(this.place.at(), page)) this.place.go(page);
  }

  /** Its sheet, or for a GM who may write the page that it doesn't have yet. */
  openCharacter(sheetId: number): void {
    if (this.mayWrite()) this.place.go({ kind: 'character', sheetId });
    else this.openSheet(sheetId);
  }

  edit(): void {
    const [character, page] = [this.character(), this.gmPage()];
    if (this.open().kind === 'character' && character) this.writing.writeAbout(character);
    else if (page) this.session.edit(page);
  }

  /** With the window of the "+" beside the search. */
  askForKind(title: string): void {
    this.newButton()?.open(title);
  }

  /** What was searched for has become a title, so the search is done with. */
  writeNew(start: PageStart): void {
    this.search.close();
    if (isOnlyPicture(start.kind)) this.writing.choosePicture(start);
    else this.writing.writeNew(start.kind, start.title);
  }

  /** What is being written stays open meanwhile. */
  lookAs(player: JournalPlayer): void {
    if (!this.writing.page()) this.place.markScroll();
    this.seeAs.start(player, this.open());
  }

  toggleSearch(): void {
    if (this.search.isOpen() || this.search.words()) {
      this.search.close();
      return;
    }
    this.search.isOpen.set(true);
    // Drawn at once, so that the focus comes with the tap and a phone raises its keyboard.
    this.changes.detectChanges();
    this.finder()?.focus();
  }

  private openSheet(sheetId: number): void {
    void this.router.navigateByUrl(characterSheetPath(sheetId));
  }

  /** When the list has to make way, as when a tablet is turned, what stood beside it stays. */
  private keepOpen(isWide: boolean, open: JournalSpot): void {
    const isAtList = isList(untracked(this.place.at));
    const kept = isWide ? null : this.openedFirst;
    this.openedFirst = isWide && isAtList && !isList(open) ? open : null;
    if (kept && isAtList) untracked(() => this.place.go(kept));
  }

  /** Not from a text box, and not from another part of the page, such as the search of the rules. */
  private canTakeFocus(main: HTMLElement): boolean {
    const focused = document.activeElement;
    return !focused || focused === document.body || (this.host.contains(focused) && !main.contains(focused) && !focused.matches('textarea'));
  }

  /** Takes the focus along at once, and finds the part or the old scroll place when the text is there. */
  private arrive(main: HTMLElement, at: JournalStep, isThere: boolean): void {
    // It is another element after the editor has closed.
    if (at !== this.arrivedAt || main !== this.arrivedIn) {
      if (this.arrivedAt && this.canTakeFocus(main)) main.focus({ preventScroll: true });
      this.arrivedIn = main;
      this.arrivedAt = at;
      this.isSettled = false;
      main.scrollTop = 0;
    }
    if (!isThere || this.isSettled) return;
    this.isSettled = true;
    const part = at.kind === 'page' && at.partId
      && Array.from(main.querySelectorAll<HTMLElement>('[data-part]')).find(element => element.dataset['part'] === at.partId);
    if (part) part.scrollIntoView({ block: 'nearest' });
    // What was written last stands at the end.
    else main.scrollTop = this.page()?.session?.running && !this.session.forgotten() ? main.scrollHeight : at.scroll ?? 0;
  }
}
