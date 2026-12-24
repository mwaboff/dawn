import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { RouterLink } from '@angular/router';

import { onPageReturn } from '../../../../utils/page-return.utils';
import { SaveProblem } from '../../../save-problem/save-problem';
import { ChoiceState, PickedChoice, groupChoices } from '../../encounter-choice';
import { EncounterChoices } from '../../encounter-choices.service';
import { EncounterRow } from '../encounter-row/encounter-row';

const TITLES: Record<ChoiceState, string> = { inProgress: 'In progress', ready: 'Ready', finished: 'Finished' };
/** Up to this many are found by looking. */
const MAX_WITHOUT_SEARCH = 8;

/** Every encounter to switch to. Asks for the newest state each time it appears, and when the GM comes back to the page. */
@Component({
  selector: 'app-encounter-list',
  templateUrl: './encounter-list.html',
  styleUrl: './encounter-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncounterRow, RouterLink, SaveProblem],
})
export class EncounterList {
  protected readonly data = inject(EncounterChoices);
  private readonly injector = inject(Injector);

  readonly shownRunId = input.required<number | null>();
  readonly editPath = input.required<(encounterId: number) => string>();
  readonly newPath = input.required<string>();
  /** Where all of the GM's encounters are. */
  readonly listPath = input.required<string>();

  readonly picked = output<PickedChoice>();

  readonly titles = TITLES;
  readonly query = signal('');
  private readonly all = computed(() =>
    groupChoices(this.data.encounters() ?? [], this.data.fightList.all(), this.shownRunId(), this.data.fightList.campaignId()));
  /** Nothing is ready for this campaign, but the GM has encounters that could be. */
  readonly isReadyElsewhere = computed(() => {
    const campaignId = this.data.fightList.campaignId();
    if (campaignId === undefined || this.all().some(({ state }) => state === 'ready')) return false;
    return (this.data.encounters() ?? []).some(encounter => encounter.campaignId !== campaignId);
  });
  /** A new encounter is made for the campaign the list is of. */
  readonly newQuery = computed(() => {
    const campaign = this.data.fightList.campaignId();
    return campaign === undefined ? {} : { campaign };
  });
  readonly count = computed(() => this.all().reduce((sum, { choices }) => sum + choices.length, 0));
  readonly hasSearch = computed(() => this.count() > MAX_WITHOUT_SEARCH);
  readonly groups = computed(() => {
    const query = this.hasSearch() ? this.query().trim().toLowerCase() : '';
    return this.all()
      .map(({ state, choices }) => ({ state, choices: choices.filter(({ name }) => name.toLowerCase().includes(query)) }))
      .filter(({ choices }) => choices.length > 0);
  });
  readonly problem = computed(() => this.data.problem()?.() ?? '');
  readonly loadProblem = computed(() => {
    if (!this.data.loadFailed()) return '';
    if (this.data.fightList.isForbidden()) return "You no longer run this campaign, so its fights can't be loaded.";
    return this.count() > 0 ? 'This list may be out of date or not complete.' : "Couldn't load your encounters.";
  });

  /** Trying again doesn't bring back the campaign. */
  readonly retryLabel = computed(() => (this.data.fightList.isForbidden() ? undefined : 'Try again to load the encounters'));

  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly rows = viewChildren(EncounterRow);

  constructor() {
    this.data.problem.set(null);
    this.data.reload();
    // The page's `FightList` loads the fights itself then.
    onPageReturn(() => this.data.reloadEncounters());

    let isPlaced = false;
    effect(() => {
      const rows = this.rows();
      if (isPlaced || this.data.loading() || rows.length === 0) return;
      isPlaced = true;
      const shown = rows.find(row => row.isOnScreen());
      if (shown) afterNextRender(() => shown.scrollIntoView(), { injector: this.injector });
    });

    let busyId: number | null = null;
    effect(() => {
      const before = busyId;
      busyId = this.data.busyId();
      if (before !== null && busyId === null) this.keepFocus(before);
    });
    effect(() => {
      this.groups();
      // Still on the page as it was. A row that changes its group is built anew.
      const focused = untracked(this.rows).find(row => row.hasFocus());
      if (focused) this.keepFocus(untracked(focused.choice).encounterId);
    });
  }

  onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  /** The pressed button is gone. */
  onLoadAgain(): void {
    this.data.problem.set(null);
    this.data.reload();
    afterNextRender(() => this.focusList(), { injector: this.injector });
  }

  /** For when the focused button is disabled or goes. Leaves the focus alone if it is somewhere else then. */
  private keepFocus(encounterId: number): void {
    afterNextRender(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const row = this.rows().find(({ choice }) => choice().encounterId === encounterId);
      if (row) row.focus();
      else this.focusList();
    }, { injector: this.injector });
  }

  private focusList(): void {
    this.list().nativeElement.focus({ preventScroll: true });
  }
}
