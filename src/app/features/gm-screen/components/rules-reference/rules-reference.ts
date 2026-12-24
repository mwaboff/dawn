import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, output, signal, untracked, viewChild } from '@angular/core';

import { EscapeStack } from '../../../../shared/services/escape-stack.service';
import { hostWidth } from '../../../../shared/utils/host-width.utils';
import { STATIC_GM_PANELS } from '../../content/panel-registry';
import { RulePlace } from '../../models/gm-panel.model';
import { RulesList } from './components/rules-list/rules-list';
import { RulesResults } from './components/rules-results/rules-results';
import { RulesTopic } from './components/rules-topic/rules-topic';
import { PinnedRules } from './pinned-rules.service';
import { searchRules } from './rules-search';

/** From this width, in px, the list and the topic fit side by side. */
const WIDE = 700;

/**
 * All rules topics, with a search. It lays itself out by its own width: the list beside the topic, or one
 * of them at a time. The host gives it a height, and may put a button beside the search box.
 */
@Component({
  selector: 'app-rules-reference',
  templateUrl: './rules-reference.html',
  styleUrl: './rules-reference.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RulesList, RulesResults, RulesTopic],
  host: { '[class.is-wide]': 'isWide()', '(keydown.escape)': 'onEscape($event)' },
})
export class RulesReference {
  /** Escape was pressed in here. The host may use it for a way out, and then calls `preventDefault`. */
  readonly escaped = output<KeyboardEvent>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly pinned = inject(PinnedRules).topics;
  private readonly width = hostWidth();
  private readonly search = viewChild.required<ElementRef<HTMLInputElement>>('search');
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly topic = viewChild(RulesTopic);
  /** What the GM pressed in the list, for the way back. */
  private openedFrom: Element | null = null;

  private readonly escapeStack = inject(EscapeStack);
  /** The rules' place among what is open. It takes no key itself: {@link onEscape} hears it in here. */
  private readonly lookedUp = () => false;
  private removeFromStack?: () => void;

  protected readonly query = signal('');
  /** What the GM opened. With room for both, a first topic is shown until then. */
  protected readonly place = signal<RulePlace | null>(null);
  protected readonly isSearching = computed(() => this.query().trim() !== '');
  protected readonly results = computed(() => searchRules(this.query()));
  protected readonly isWide = computed(() => this.width() >= WIDE);
  protected readonly shown = computed<RulePlace | null>(() => this.place() ?? (this.isWide() ? this.firstPlace() : null));

  /** What a screen reader can't tell from the focus, which stays where it is. */
  protected readonly announcement = computed(() => {
    const count = this.results().length;
    const place = this.place();
    const opened = this.isWide() && place ? STATIC_GM_PANELS.find(({ id }) => id === place.topicId) : undefined;
    return [
      this.isSearching() ? `${count} ${count === 1 ? 'topic' : 'topics'} found` : '',
      opened ? `${opened.title} is open` : '',
    ].filter(Boolean).join('. ');
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.removeFromStack?.());
  }

  /** For the host's keyboard shortcut. */
  focusSearch(): void {
    this.moveToFront();
    this.showOnPage();
    this.search().nativeElement.focus({ preventScroll: true });
    this.search().nativeElement.select();
  }

  openTopic(topicId: string): void {
    this.moveToFront();
    this.place.set({ topicId });
  }

  /** Moves the focus to the open topic, once it is on the page. */
  focusTopic(): void {
    afterNextRender(() => {
      this.showOnPage();
      this.topic()?.focus();
    }, { injector: this.injector });
  }

  /**
   * Escape in the search box clears it, if the host has no other use for the key. The browser would do that
   * too, but only after the dice, if they are open, have taken the focus away. Then nobody is told.
   */
  protected onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    // What was opened after the rules closes before the host leads away from them.
    if (!this.escapeStack.isCovered(this.lookedUp)) this.escaped.emit(event as KeyboardEvent);
    if (event.defaultPrevented || !this.query() || event.target !== this.search().nativeElement) return;
    event.preventDefault();
    this.clearSearch();
  }

  protected clearSearch(): void {
    this.onSearch('');
    this.search().nativeElement.focus();
  }

  protected onSearch(query: string): void {
    this.query.set(query);
    if (!this.isWide()) this.place.set(null);
    this.list().nativeElement.scrollTop = 0;
  }

  /** Enter opens the best topic. */
  protected openFirst(): void {
    const first = this.results()[0];
    if (first) this.open({ topicId: first.topic.id, position: first.startAt });
  }

  protected open(place: RulePlace): void {
    this.openedFrom = document.activeElement;
    this.place.set(place);
    // The list stays in view if there is room, and so does the focus.
    if (!this.isWide()) this.focusTopic();
  }

  protected back(): void {
    const { openedFrom } = this;
    const isInList = openedFrom instanceof HTMLElement && this.list().nativeElement.contains(openedFrom);
    const target = isInList ? openedFrom : this.search().nativeElement;
    this.place.set(null);
    afterNextRender(() => target.focus({ preventScroll: true }), { injector: this.injector });
  }

  private moveToFront(): void {
    this.removeFromStack?.();
    this.removeFromStack = this.escapeStack.add(this.lookedUp);
  }

  /** On a small screen the page scrolls, and may be somewhere else. */
  private showOnPage(): void {
    this.host.scrollIntoView?.({ block: 'nearest' });
  }

  /** Not a new topic each time the GM pins or unpins one. */
  private firstPlace(): RulePlace {
    return untracked(() => ({ topicId: (this.pinned()[0] ?? STATIC_GM_PANELS[0]).id }));
  }
}
