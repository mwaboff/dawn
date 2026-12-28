import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, PLATFORM_ID, computed, effect, inject, input, linkedSignal, output, signal, untracked,
  viewChild, viewChildren,
} from '@angular/core';

import { JournalHistory } from '../../../../shared/components/journal/journal-history';
import { JournalSource } from '../../../../shared/components/journal/journal-store.service';
import { GameTable } from '../../../../shared/components/journal/table/game-table.service';
import { TableStrip } from '../../../../shared/components/journal/table/table-strip/table-strip';
// On a line of its own, as one that names anything else would load the Journal with the GM screen.
import { JournalView } from '../../../../shared/components/journal/journal-view/journal-view';
import type { JournalCovers } from '../../../../shared/components/journal/journal-view/journal-view';
import { SETTLE_MS } from '../../../../shared/services/deliberate-taps.service';
import { EscapeStack } from '../../../../shared/services/escape-stack.service';
import { LastFight } from '../../../../shared/services/last-fight.service';
import { ScreenLayout } from '../../../../shared/services/screen-layout.service';
import { isLookUpKey } from '../../components/rules-reference/is-look-up-key';
import { RulesReference } from '../../components/rules-reference/rules-reference';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { CampaignFights } from '../campaign-fights.service';
import { GmNotes } from '../gm-notes.service';
import { GmScreenContext } from '../gm-screen-context.service';
import { GmFightPanel } from '../panels/gm-fight-panel/gm-fight-panel';
import { GmNotesPanel } from '../panels/gm-notes-panel/gm-notes-panel';
import { RulesLookUp } from './rules-look-up';
import { PHONE_TABS, STAGE_TABS, StageTabId, StageTabMark, StageTabMarks } from './stage-tab.model';
import { StageTabs } from './stage-tabs/stage-tabs';
import { createTabOrder } from './tab-order';

const COVERED: readonly JournalCovers[] = ['none', 'top', 'all'];

/**
 * The large area of the GM screen, one tab at a time. A tab loads when it is first opened. After that it
 * stays on the page, out of sight, with everything typed in it and its place.
 *
 * On a phone the tabs are a bar at the bottom, with two more: the party and the countdowns, which the page
 * shows in the place of the stage.
 *
 * The rules are a tab, and also open beside the other tabs, which make room for them. Nothing that the GM is
 * working on is covered or built anew for that. See `RulesLookUp`.
 */
@Component({
  selector: 'app-table-stage',
  templateUrl: './table-stage.html',
  styleUrl: './table-stage.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GmFightPanel, GmNotesPanel, JournalView, NgTemplateOutlet, RulesReference, StageTabs, TableStrip],
  host: {
    '[class.is-phone]': 'isPhone()',
    '[class.is-covering]': "covers() !== 'none'",
    '[class.is-without-tabs]': "covers() === 'all'",
    '[class.is-settling]': 'isSettling()',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class TableStage implements OnInit {
  private readonly lastFight = inject(LastFight);
  private readonly context = inject(GmScreenContext);
  private readonly fights = inject(CampaignFights);
  protected readonly notes = inject(GmNotes);
  private readonly countdowns = inject(CampaignCountdowns);
  private readonly escapeStack = inject(EscapeStack);
  protected readonly table = inject(GameTable);
  private readonly screen = inject(ScreenLayout);
  protected readonly isPhone = this.screen.isPhone;

  /** The tab that the address asks for. Read once. */
  readonly startTab = input<string>();
  /** The rules were asked for. Comes before they are shown, for whatever covers them to make way. */
  readonly lookingUp = output<void>();
  /** The GM is done with a change of order that began with {@link reorder}. */
  readonly reorderFinished = output<void>();

  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly wideOrder = createTabOrder({ tabs: STAGE_TABS, name: 'gm-tabs', isBrowser: this.isBrowser });
  private readonly phoneOrder = createTabOrder({ tabs: PHONE_TABS, name: 'gm-tabs-phone', isBrowser: this.isBrowser });
  protected readonly order = computed(() => (this.isPhone() ? this.phoneOrder : this.wideOrder));

  /** Where the GM is in the Journal, and on which tab, so that the browser's Back leads through the Journal before it leaves the GM screen. */
  private readonly history = new JournalHistory({
    tabs: { open: () => this.active(), show: tab => this.active.set(this.tabFor(this.isPhone(), tab as StageTabId)) },
    closeFront: () => this.escapeStack.closeWindow() || (this.active() === 'journal' && this.journal()?.closeFront() === true),
  });
  protected readonly journalWay = this.history.way;

  /** The last tab that larger screens have too. They show it in the place of a phone's own. */
  private lastWideTab = this.wideOrder.opensOn();
  /** A phone's own tab while a larger screen shows another in its place. */
  private setAside: { tab: StageTabId; shown: StageTabId } | null = null;
  /**
   * The party and the countdowns are no tabs on a larger screen. A window that becomes a phone's again, with
   * the tab not changed in between, is back on them.
   */
  readonly active = linkedSignal<boolean, StageTabId>({
    source: this.isPhone,
    computation: (isPhone, previous) => untracked(() => (previous ? this.tabFor(isPhone, previous.value) : this.firstTab())),
  });
  protected readonly campaignId = this.context.campaignId;
  protected readonly journalSource: JournalSource = { role: 'gm' };
  protected readonly journalCovers = signal<JournalCovers>('none');
  /** Something else has just come under the finger, such as rows or tabs that the Journal gave back. */
  protected readonly isSettling = signal(false);
  private settling: ReturnType<typeof setTimeout> | undefined;
  private wasJournal: boolean | undefined;
  /** What the open tab needs of a phone's screen besides its own place. */
  readonly covers = computed<JournalCovers>(() => {
    if (!this.isPhone()) return 'none';
    if (this.active() === 'journal') return this.journalCovers();
    return this.active() === 'rules' ? 'top' : 'none';
  });
  protected readonly areNotesUnsaved = computed(() => ['failed', 'changed'].includes(this.notes.status()) || this.notes.tooLongBy() > 0);
  /** What the GM has to know about a tab that may be out of sight. */
  protected readonly marks = computed<StageTabMarks>(() => {
    const count = this.fights.inProgress().length;
    // Beside a phone's tabs there is no room for more, and a problem comes first.
    const isShowing = this.isPhone() && this.table.shown() !== null && !this.areNotesUnsaved();
    return {
      journal: markOf(isShowing ? 'on the table' : '', this.areNotesUnsaved()),
      countdowns: markOf('', this.countdowns.failures().size > 0),
      fight: markOf(count > 0 ? `${count} in progress` : '', this.fights.hasFailedMarks()),
    };
  });
  /** Tabs that have been opened. */
  protected readonly opened = linkedSignal<StageTabId, ReadonlySet<StageTabId>>({
    source: this.active,
    computation: (active, previous) => new Set([...(previous?.value ?? []), active]),
  });

  private readonly tabRow = viewChild(StageTabs);
  /** By its name in the template: as a class it would load the Journal with the GM screen. */
  private readonly journal = viewChild<JournalView>('journal');
  private readonly rulesTab = viewChild<RulesReference>('rulesTab');
  private readonly rulesBeside = viewChildren<RulesReference>('rulesBeside');
  readonly isReordering = computed(() => this.tabRow()?.isReordering() ?? false);
  protected readonly rules = new RulesLookUp({
    active: this.active,
    opened: this.opened,
    canBeBeside: computed(() => !this.isPhone()),
    rulesTab: this.rulesTab,
    rulesBeside: this.rulesBeside,
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.settling));
    // The page opens again on the tab the GM was on last.
    effect(() => {
      const tab = this.active();
      untracked(() => {
        this.order().use(tab);
        if (isWideTab(tab)) this.lastWideTab = tab;
        const isJournal = tab === 'journal';
        // The party above the tabs is shorter while the Journal is open.
        if (this.wasJournal === !isJournal && this.screen.kind() === 'upright') this.settle();
        this.wasJournal = isJournal;
      });
    });
  }

  reorder(): void {
    this.tabRow()?.startReordering();
  }

  ngOnInit(): void {
    if (this.startTab() === 'journal') {
      this.active.set('journal');
      return;
    }
    // The fight buttons of the builder and of the lists of encounters lead here.
    const campaignId = this.context.campaignId();
    if (campaignId !== null && this.lastFight.requested(campaignId) !== null) this.active.set('fight');
  }

  /** What the browser's Back does before it goes anywhere: closes the window in front, or what lies over the open place of the Journal. */
  closeFront(): boolean {
    return this.history.closeFront();
  }

  lookUp(): void {
    this.lookingUp.emit();
    this.rules.lookUp();
  }

  openTopic(topicId: string): void {
    this.lookingUp.emit();
    this.rules.openTopic(topicId);
  }

  /** Shows the GM what lies on the table. */
  protected openInJournal(pageId: string): void {
    this.active.set('journal');
    const journal = this.journal();
    if (journal) journal.openPage(pageId);
    // It opens there as soon as its code is here.
    else this.journalWay.set({ at: { kind: 'page', pageId }, trail: [{ kind: 'start' }] });
  }

  protected onJournalCovers(covers: JournalCovers): void {
    const isLess = COVERED.indexOf(covers) < COVERED.indexOf(this.journalCovers());
    this.journalCovers.set(covers);
    if (isLess) this.settle();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!isLookUpKey(event)) return;
    event.preventDefault();
    this.lookUp();
  }

  private settle(): void {
    clearTimeout(this.settling);
    this.isSettling.set(true);
    this.settling = setTimeout(() => this.isSettling.set(false), SETTLE_MS);
  }

  /** The one that was open here before a reload, or else the last one of this device. */
  private firstTab(): StageTabId {
    const { tabBefore } = this.history;
    return this.order().tabs().find(({ id }) => id === tabBefore)?.id ?? this.order().opensOn();
  }

  /** The tab to show now that the window is, or is no longer, a phone's. */
  private tabFor(isPhone: boolean, tab: StageTabId): StageTabId {
    const aside = this.setAside;
    this.setAside = null;
    if (isPhone) return aside?.shown === tab ? aside.tab : tab;
    if (isWideTab(tab)) return tab;
    this.setAside = { tab, shown: this.lastWideTab };
    return this.lastWideTab;
  }
}

function isWideTab(id: StageTabId): boolean {
  return STAGE_TABS.some(tab => tab.id === id);
}

function markOf(state: string, isProblem: boolean): StageTabMark | undefined {
  const text = [state, isProblem ? 'not saved' : ''].filter(Boolean).join(', ');
  return text ? { text, isProblem } : undefined;
}
