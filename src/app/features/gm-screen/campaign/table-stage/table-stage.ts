import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, PLATFORM_ID, afterNextRender, computed, inject, linkedSignal, signal, viewChild, viewChildren } from '@angular/core';

import { hostWidth } from '../../../../shared/utils/host-width.utils';
import { createStoredIds } from '../../../../shared/utils/stored-ids';
import { isInField, isLookUpKey } from '../../components/rules-reference/is-look-up-key';
import { RulesReference } from '../../components/rules-reference/rules-reference';
import { CampaignFights } from '../campaign-fights.service';
import { GmNotes } from '../gm-notes.service';
import { EncounterBuilderPanel } from '../panels/encounter-builder-panel/encounter-builder-panel';
import { GmNotesPanel } from '../panels/gm-notes-panel/gm-notes-panel';
import { STAGE_TABS, StageTabId, StageTabMark, StageTabMarks } from './stage-tab.model';
import { StageTabs } from './stage-tabs/stage-tabs';

/** From this width, in px, the rules fit beside another tab. */
const ROOM_FOR_RULES = 720;

const RULES_BESIDE_AT_FIRST: readonly string[] = ['notes'];

/** Where the GM was before going to the rules. */
interface CameFrom {
  readonly element: HTMLElement;
  readonly tab: StageTabId;
  /** Set if the rules were opened for this, and close again on the way back. */
  readonly openedRules: boolean;
}

/**
 * The large area of the GM screen, one tab at a time. A tab loads when it is first opened. After that it
 * stays on the page, out of sight, with everything typed in it and its place.
 *
 * The rules are a tab, and also open beside the other tabs, which make room for them. Nothing that the GM is
 * working on is covered or built anew for that.
 */
@Component({
  selector: 'app-table-stage',
  templateUrl: './table-stage.html',
  styleUrl: './table-stage.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncounterBuilderPanel, GmNotesPanel, RulesReference, StageTabs],
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class TableStage {
  private readonly fights = inject(CampaignFights);
  private readonly notes = inject(GmNotes);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly width = hostWidth();
  /** The tabs that have the rules beside them, as the GM left them on this device. */
  private readonly savedTabsWithRules = createStoredIds({ storageKey: 'rules-beside', isBrowser: isPlatformBrowser(inject(PLATFORM_ID)) });

  protected readonly tabs = STAGE_TABS;

  readonly active = signal<StageTabId>(STAGE_TABS[0].id);
  /** What the GM has to know about a tab that may be out of sight. */
  protected readonly marks = computed<StageTabMarks>(() => {
    const count = this.fights.inProgress().length;
    const isNotesProblem = ['failed', 'changed'].includes(this.notes.status()) || this.notes.tooLongBy() > 0;
    return {
      notes: markOf('', isNotesProblem),
      fight: markOf(count > 0 ? `${count} in progress` : '', this.fights.hasFailedMarks()),
    };
  });
  /** Tabs that have been opened. Notes don't wait for that, because their panel takes in what another GM writes. */
  protected readonly opened = linkedSignal<StageTabId, ReadonlySet<StageTabId>>({
    source: this.active,
    computation: (active, previous) => new Set([...(previous?.value ?? []), active]),
  });

  private readonly hasRoomForRules = computed(() => this.width() >= ROOM_FOR_RULES);
  /** The opened tabs that have the rules beside them. */
  protected readonly tabsWithRules = computed<readonly StageTabId[]>(() => {
    const saved = this.savedTabsWithRules.ids() ?? RULES_BESIDE_AT_FIRST;
    return this.hasRoomForRules() ? STAGE_TABS.map(({ id }) => id).filter(id => id !== 'rules' && saved.includes(id) && this.opened().has(id)) : [];
  });

  private readonly rulesTab = viewChild<RulesReference>('rulesTab');
  private readonly rulesBeside = viewChildren<RulesReference>('rulesBeside');
  private cameFrom: CameFrom | null = null;

  /** Goes to the search of the rules: beside the open tab, or in their own. */
  lookUp(): void {
    this.showRules();
    this.withRules(rules => rules.focusSearch());
  }

  /** Opens a topic. A GM who is typing can go on, as long as the text stays in view. */
  openTopic(topicId: string): void {
    const isTyping = isInField(document.activeElement);
    this.showRules();
    this.withRules(rules => {
      rules.openTopic(topicId);
      if (!isTyping || this.active() === 'rules') rules.focusTopic();
    });
  }

  protected hasRulesBeside(tab: StageTabId): boolean {
    return this.tabsWithRules().includes(tab);
  }

  protected closeBeside(): void {
    this.setRulesBeside(this.active(), false);
    this.goBack(this.cameFrom);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!isLookUpKey(event)) return;
    event.preventDefault();
    this.lookUp();
  }

  /** Remembers what had the focus when the GM clicks into the rules. */
  protected onRulesFocus(event: FocusEvent): void {
    const from = event.relatedTarget;
    const isFromRules = (event.currentTarget as HTMLElement).contains(from as Node | null);
    if (from instanceof HTMLElement && !isFromRules && from !== this.cameFrom?.element) {
      this.cameFrom = { element: from, tab: this.active(), openedRules: false };
    }
  }

  /** Undoes the look-up: the focus goes back, and rules that were opened for it close. */
  protected onRulesEscape(event: Event): void {
    const { cameFrom } = this;
    const isInOwnTab = this.active() === 'rules';
    if (!cameFrom || (cameFrom.tab !== this.active() && !(isInOwnTab && cameFrom.openedRules))) return;

    // Or the browser clears the search box.
    event.preventDefault();
    if (isInOwnTab) this.active.set(cameFrom.tab);
    else if (cameFrom.openedRules) this.setRulesBeside(cameFrom.tab, false);
    this.goBack(cameFrom);
  }

  private showRules(): void {
    const tab = this.active();
    const isInSight = tab === 'rules' || this.hasRulesBeside(tab);
    const element = document.activeElement;
    if (element instanceof HTMLElement && !element.closest('app-rules-reference')) {
      this.cameFrom = { element, tab, openedRules: !isInSight };
    }
    if (isInSight) return;
    if (this.hasRoomForRules()) this.setRulesBeside(tab, true);
    else this.active.set('rules');
  }

  private withRules(act: (rules: RulesReference) => void): void {
    afterNextRender(() => {
      const tab = this.active();
      const rules = tab === 'rules' ? this.rulesTab() : this.rulesBeside()[this.tabsWithRules().indexOf(tab)];
      if (rules) act(rules);
    }, { injector: this.injector });
  }

  private goBack(cameFrom: CameFrom | null): void {
    this.cameFrom = null;
    afterNextRender(() => {
      const element = cameFrom?.element;
      const canTakeFocus = element?.isConnected && element !== document.body && !element.closest('[inert]');
      const target = canTakeFocus ? element : this.host.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      // Leaves a text box scrolled as it was, and moves the page only if that is out of sight.
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'nearest' });
    }, { injector: this.injector });
  }

  private setRulesBeside(tab: StageTabId, isBeside: boolean): void {
    const others = (this.savedTabsWithRules.ids() ?? RULES_BESIDE_AT_FIRST).filter(id => id !== tab);
    this.savedTabsWithRules.save(isBeside ? [...others, tab] : others);
  }
}

function markOf(state: string, isProblem: boolean): StageTabMark | undefined {
  const text = [state, isProblem ? 'not saved' : ''].filter(Boolean).join(', ');
  return text ? { text, isProblem } : undefined;
}
