import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SaveProblem } from '../../../save-problem/save-problem';
import { ChoiceState, PickedChoice, groupChoices } from '../../encounter-choice';
import { EncounterChoices } from '../../encounter-choices.service';
import { EncounterRow } from '../encounter-row/encounter-row';

const TITLES: Record<ChoiceState, string> = { inProgress: 'In progress', ready: 'Ready', finished: 'Finished' };
/** Up to this many are found by looking. */
const MAX_WITHOUT_SEARCH = 8;

/** Every encounter to switch to. Asks for the newest state each time it appears. */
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

  readonly picked = output<PickedChoice>();

  readonly titles = TITLES;
  readonly query = signal('');
  private readonly all = computed(() => groupChoices(this.data.encounters() ?? [], this.data.fightList.all(), this.shownRunId()));
  readonly count = computed(() => this.all().reduce((sum, { choices }) => sum + choices.length, 0));
  readonly hasSearch = computed(() => this.count() > MAX_WITHOUT_SEARCH);
  readonly groups = computed(() => {
    const query = this.hasSearch() ? this.query().trim().toLowerCase() : '';
    return this.all()
      .map(({ state, choices }) => ({ state, choices: choices.filter(({ name }) => name.toLowerCase().includes(query)) }))
      .filter(({ choices }) => choices.length > 0);
  });
  readonly loadProblem = computed(() => {
    if (!this.data.loadFailed()) return '';
    return this.count() > 0 ? 'This list may be out of date or not complete.' : "Couldn't load your encounters.";
  });

  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly rows = viewChildren(EncounterRow);

  constructor() {
    this.data.problem.set(null);
    this.data.reload();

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

  /** For when the focused button is disabled or goes. Leaves the focus alone if it is somewhere else then. */
  private keepFocus(encounterId: number): void {
    afterNextRender(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const row = this.rows().find(({ choice }) => choice().encounterId === encounterId);
      if (row) row.focus();
      else this.list().nativeElement.focus();
    }, { injector: this.injector });
  }
}
