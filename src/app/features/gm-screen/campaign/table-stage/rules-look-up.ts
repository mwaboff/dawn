import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, ElementRef, Injector, PLATFORM_ID, Signal, WritableSignal, afterNextRender, computed, inject, linkedSignal, untracked } from '@angular/core';

import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { EscapeStack } from '../../../../shared/services/escape-stack.service';
import { ScreenLayout } from '../../../../shared/services/screen-layout.service';
import { hostWidth } from '../../../../shared/utils/host-width.utils';
import { createStoredIds } from '../../../../shared/utils/stored-ids';
import { isInField } from '../../components/rules-reference/is-look-up-key';
import { RulesReference } from '../../components/rules-reference/rules-reference';
import { STAGE_TABS, StageTabId } from './stage-tab.model';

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

/** What looking up a rule needs to know of the stage. */
export interface StageForRules {
  readonly active: WritableSignal<StageTabId>;
  readonly opened: Signal<ReadonlySet<StageTabId>>;
  /** Not on a phone, however wide it is when held sideways. */
  readonly canBeBeside: Signal<boolean>;
  readonly rulesTab: Signal<RulesReference | undefined>;
  /** In the order of `tabsWithRules`. */
  readonly rulesBeside: Signal<readonly RulesReference[]>;
}

/**
 * Looking up a rule while the GM is busy in another tab, and the way back. The rules open beside that tab,
 * or in their own if there is no room.
 *
 * Rules beside a tab stay on the page when the room goes, as when a tablet is turned: over the tab if the
 * GM was using them, and otherwise out of sight until there is room again.
 *
 * Make it in a field of the stage, because it needs that component's element and lifetime.
 */
export class RulesLookUp {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly width = hostWidth();
  /** The tabs that have the rules beside them, as the GM left them on this device. */
  private readonly savedTabs = createStoredIds({ storageKey: 'rules-beside', isBrowser: isPlatformBrowser(inject(PLATFORM_ID)) });
  private readonly hasRoom = computed(() => this.stage.canBeBeside() && this.width() >= ROOM_FOR_RULES);
  private cameFrom: CameFrom | null = null;
  private readonly screen = inject(ScreenLayout);
  private readonly dice = inject(DiceRollerService);
  private readonly escapeStack = inject(EscapeStack);
  /**
   * Where the rules stand among what is open: one place for the whole stage, because only the rules on
   * screen can hear the key. It takes none itself, {@link onEscape} gets it from them.
   */
  private readonly lookedUp = () => false;
  private leaveStack?: () => void;

  /** The opened tabs that the GM wants the rules beside. */
  private readonly wanted = computed<readonly StageTabId[]>(() => {
    const saved = this.savedTabs.ids() ?? RULES_BESIDE_AT_FIRST;
    return STAGE_TABS.map(({ id }) => id).filter(id => id !== 'rules' && saved.includes(id) && this.stage.opened().has(id));
  });
  /** The tabs that have rules of their own on the page. None are made where there is no room. */
  readonly tabsWithRules = linkedSignal<{ hasRoom: boolean; wanted: readonly StageTabId[] }, readonly StageTabId[]>({
    source: () => ({ hasRoom: this.hasRoom(), wanted: this.wanted() }),
    computation: ({ hasRoom, wanted }, previous) => (hasRoom ? wanted : wanted.filter(id => previous?.value.includes(id))),
  });
  /** Those that the GM was using when the room went, which lie over their tab. */
  private readonly over = linkedSignal<boolean, readonly StageTabId[]>({
    source: this.hasRoom,
    computation: hasRoom =>
      hasRoom ? [] : untracked(() => this.tabsWithRules().filter((_, i) => this.stage.rulesBeside()[i]?.isInUse())),
  });

  constructor(private readonly stage: StageForRules) {
    inject(DestroyRef).onDestroy(() => this.leaveStack?.());
  }

  /** Goes to the search of the rules: beside the open tab, or in their own. */
  lookUp(): void {
    this.show();
    this.withRules(rules => rules.focusSearch());
  }

  /** Opens a topic. A GM who is typing can go on, as long as the text stays in view. */
  openTopic(topicId: string): void {
    const isTyping = isInField(document.activeElement);
    this.show();
    this.withRules(rules => {
      rules.openTopic(topicId);
      if (!isTyping || this.stage.active() === 'rules') rules.focusTopic();
    });
  }

  /** The rules are beside this tab, which makes room for them. */
  makesRoom(tab: StageTabId): boolean {
    return this.hasRoom() && this.tabsWithRules().includes(tab);
  }

  /** The rules are over this tab, for lack of room beside it. */
  isOver(tab: StageTabId): boolean {
    return !this.hasRoom() && this.tabsWithRules().includes(tab) && this.over().includes(tab);
  }

  /** The rules of this tab are in sight, beside it or over it. */
  isShown(tab: StageTabId): boolean {
    return this.makesRoom(tab) || this.isOver(tab);
  }

  close(): void {
    this.setBeside(this.stage.active(), false);
    this.goBack(this.cameFrom);
  }

  /** Remembers what had the focus when the GM clicks into the rules. */
  onFocus(event: FocusEvent): void {
    const from = event.relatedTarget;
    const isFromRules = (event.currentTarget as HTMLElement).contains(from as Node | null);
    if (from instanceof HTMLElement && !isFromRules && from !== this.cameFrom?.element) {
      this.cameFrom = { element: from, tab: this.stage.active(), openedRules: false };
    }
  }

  /** Undoes the look-up: the focus goes back, and rules that were opened for it close. */
  onEscape(event: KeyboardEvent): void {
    // What was opened after the look-up closes first.
    if (this.escapeStack.isCovered(this.lookedUp)) return;
    const { cameFrom } = this;
    const tab = this.stage.active();
    const isInOwnTab = tab === 'rules';
    if (!cameFrom || (cameFrom.tab !== tab && !(isInOwnTab && cameFrom.openedRules))) return;

    // Tells a countdown's window or the dice, if they are open too, that the key has been used.
    event.preventDefault();
    if (isInOwnTab) this.stage.active.set(cameFrom.tab);
    else if (cameFrom.openedRules) this.setBeside(cameFrom.tab, false);
    this.goBack(cameFrom);
  }

  private show(): void {
    this.leaveStack?.();
    this.leaveStack = this.escapeStack.add(this.lookedUp);
    // The tray of a phone would lie over the rules.
    if (this.screen.isPhone()) this.dice.close();
    const tab = this.stage.active();
    const isInSight = tab === 'rules' || this.isShown(tab);
    const element = document.activeElement;
    if (element instanceof HTMLElement && !element.closest('app-rules-reference')) {
      this.cameFrom = { element, tab, openedRules: !isInSight };
    }
    if (isInSight) return;
    if (this.hasRoom()) this.setBeside(tab, true);
    else this.stage.active.set('rules');
  }

  private withRules(act: (rules: RulesReference) => void): void {
    afterNextRender(() => {
      const tab = this.stage.active();
      const rules = tab === 'rules' ? this.stage.rulesTab() : this.stage.rulesBeside()[this.tabsWithRules().indexOf(tab)];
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

  private setBeside(tab: StageTabId, isBeside: boolean): void {
    this.savedTabs.update(saved => {
      const others = (saved ?? RULES_BESIDE_AT_FIRST).filter(id => id !== tab);
      return isBeside ? [...others, tab] : others;
    });
  }
}
