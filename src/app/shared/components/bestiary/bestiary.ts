import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LiveAnnouncer } from '@angular/cdk/a11y';

import { AuthService } from '../../../core/services/auth.service';
import { AdversaryService } from '../../services/adversary.service';
import { focusAfterRender } from '../../utils/focus.utils';
import { SaveProblem } from '../save-problem/save-problem';
import { AddProgress, BestiaryFilters, BestiaryPick, BestiarySort, NO_FILTERS, PointsLeftWith } from './bestiary.model';
import { describeFilters, filterEntries, sortEntries, toBestiaryEntries } from './bestiary.utils';
import { BestiaryFilterBar } from './components/bestiary-filter-bar/bestiary-filter-bar';
import { BestiaryList } from './components/bestiary-list/bestiary-list';

const TYPING_PAUSE_MS = 150;
/** How long the Add button shows a check after adding. */
const ADDED_CHECK_MS = 1200;

/**
 * Every adversary in one list to search, compare and pick from. It lays itself out by its own width.
 * Give it a height and only the list scrolls; without one it is as long as the list, the
 * page scrolls, and the column header scrolls away with it.
 */
@Component({
  selector: 'app-bestiary',
  templateUrl: './bestiary.html',
  styleUrl: './bestiary.css',
  imports: [BestiaryFilterBar, BestiaryList, SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Bestiary {
  private readonly adversaryService = inject(AdversaryService);
  private readonly authService = inject(AuthService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly injector = inject(Injector);

  /** Minions are added in groups of this size. */
  readonly partySize = input(1);
  /** How many of each adversary the fight holds, by adversary id. */
  readonly inFight = input<ReadonlyMap<number, number>>(new Map());
  /** Leave it out where there is no budget. */
  readonly pointsLeftWith = input<PointsLeftWith>();
  /** The list shows this tier from when it is known, until the GM chooses tiers. */
  readonly startTier = input<number>();
  /** By adversary id, for a host where adding takes a moment and can fail. Leave it out where it happens at once. */
  readonly addProgress = input<ReadonlyMap<number, AddProgress>>();

  readonly picked = output<BestiaryPick>();
  /** What "Add" would add in the row that is pointed at or has focus; null when there is none. */
  readonly previewed = output<BestiaryPick | null>();

  private readonly summaryText = viewChild.required<ElementRef<HTMLElement>>('summaryText');
  private readonly list = viewChild(BestiaryList);

  /** Follows the user, so the list is loaded again when someone else signs in. */
  readonly adversaries = rxResource({
    params: () => this.authService.user()?.id,
    stream: () => this.adversaryService.getAllAdversaries(),
  });

  readonly sort = signal<BestiarySort>({ by: 'name', descending: false });
  readonly filters = signal(NO_FILTERS);
  /** `filters` after a pause in typing, so the list is not redrawn and read out at every letter. */
  private readonly appliedFilters = signal(NO_FILTERS);
  private typingTimeout?: ReturnType<typeof setTimeout>;
  private tiersChosen = false;

  private readonly entries = computed(() =>
    toBestiaryEntries(this.adversaries.hasValue() ? this.adversaries.value() : [], this.partySize()));
  private readonly sorted = computed(() => sortEntries(this.entries(), this.sort()));
  readonly visible = computed(() =>
    filterEntries(this.sorted(), this.appliedFilters(), this.pointsLeftWith(), this.sort().by));

  readonly searchedText = computed(() => this.appliedFilters().search.trim());
  readonly filterDescription = computed(() => describeFilters(this.appliedFilters()));
  readonly summary = computed(() => {
    if (this.adversaries.error()) return '';
    if (!this.adversaries.hasValue()) return 'Loading adversaries…';
    const total = this.entries().length;
    const noun = total === 1 ? 'adversary' : 'adversaries';
    const description = this.filterDescription();
    return description ? `${this.visible().length} of ${total} ${noun}: ${description}` : `${total} ${noun}`;
  });

  /** How many the search alone finds, for when all filters together find nothing. */
  readonly hiddenMatches = computed(() => {
    const search = this.searchedText();
    if (this.visible().length || !search) return 0;
    return filterEntries(this.entries(), { ...NO_FILTERS, search }).length;
  });
  /** The fight has no room, as far as the list can tell, so "Fits what is left" alone shows nothing. */
  readonly nothingFits = computed(() => {
    const pointsLeftWith = this.pointsLeftWith();
    return this.appliedFilters().affordable && !!pointsLeftWith && !this.entries().some(entry => pointsLeftWith(entry) >= 0);
  });

  readonly pointedId = signal<number | null>(null);
  /** Ends by itself when the row goes away, for whatever reason. */
  private readonly preview = computed(() =>
    this.list()?.rows().find(({ adversary }) => adversary.id === this.pointedId()) ?? null);

  readonly justAddedId = signal<number | null>(null);
  /** Pressed, but not in the fight yet. */
  private readonly adding = new Map<number, BestiaryPick>();
  private addedTimeout?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const tier = this.startTier();
      if (tier === undefined || this.tiersChosen) return;
      untracked(() => {
        this.filters.update(filters => ({ ...filters, tiers: [tier] }));
        this.applyFilters();
      });
    });

    effect(() => {
      const preview = this.preview();
      if (!preview) this.pointedId.set(null);
      this.previewed.emit(preview);
    });

    let before = this.inFight();
    effect(() => {
      const now = this.inFight();
      for (const [id, { adversary }] of this.adding) {
        const count = now.get(id) ?? 0;
        if (count > (before.get(id) ?? 0)) this.showAdded(id, `Added ${adversary.name}. ${count} in fight.`);
      }
      before = now;
    });

    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.typingTimeout);
      clearTimeout(this.addedTimeout);
    });
  }

  onFiltersChange(filters: BestiaryFilters): void {
    const typing = filters.search !== '' && filters.search !== this.filters().search;
    this.tiersChosen ||= filters.tiers !== this.filters().tiers;
    this.filters.set(filters);
    clearTimeout(this.typingTimeout);
    if (typing) this.typingTimeout = setTimeout(() => this.applyFilters(), TYPING_PAUSE_MS);
    else this.applyFilters();
  }

  /** The button that was pressed goes away, so focus moves to the line that says what is shown now. */
  clearFilters(keep: Partial<BestiaryFilters> = {}): void {
    this.onFiltersChange({ ...NO_FILTERS, ...keep });
    focusAfterRender(this.summaryText, this.injector);
  }

  retry(): void {
    this.adversaries.reload();
    focusAfterRender(this.summaryText, this.injector);
  }

  onListEntered(): void {
    clearTimeout(this.typingTimeout);
    this.applyFilters();
    afterNextRender(() => this.list()?.focusFirst(), { injector: this.injector });
  }

  onPicked(pick: BestiaryPick): void {
    this.adding.set(pick.adversary.id, pick);
    this.picked.emit(pick);

    // With only what is affordable shown, the row can go away under the button that was pressed.
    afterNextRender(() => {
      if (this.visible().some(({ adversary }) => adversary.id === pick.adversary.id)) return;
      this.summaryText().nativeElement.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  /** Only once the fight holds it, because adding can fail. */
  private showAdded(id: number, message: string): void {
    // With more on the way, the next one is reported too.
    if (!this.addProgress()?.get(id)?.onTheWay) this.adding.delete(id);
    this.announcer.announce(message);
    this.justAddedId.set(id);
    clearTimeout(this.addedTimeout);
    this.addedTimeout = setTimeout(() => this.justAddedId.set(null), ADDED_CHECK_MS);
  }

  private applyFilters(): void {
    this.appliedFilters.set(this.filters());
    this.list()?.startAtTop();
  }
}
