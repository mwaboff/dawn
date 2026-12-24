import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, viewChild,
} from '@angular/core';

import { BestiaryPick } from '../../../../../shared/components/bestiary/bestiary.model';
import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { EncounterDraft } from '../../encounter-draft';
import { BattlePointMeter, BudgetPreview } from '../battle-point-meter/battle-point-meter';
import { FightRow } from '../fight-row/fight-row';
import { FightSettings } from '../fight-settings/fight-settings';

/** How long the row of an adversary that was just added stays lit. */
const ADDED_MS = 1200;

/** "This fight": the budget, which never scrolls away, and below it all that is in the fight. */
@Component({
  selector: 'app-fight-panel',
  templateUrl: './fight-panel.html',
  styleUrl: './fight-panel.css',
  imports: [BattlePointMeter, FightRow, FightSettings],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FightPanel {
  private readonly injector = inject(Injector);

  readonly draft = input.required<EncounterDraft>();
  /** What the list would add next. */
  readonly nextPick = input<BestiaryPick | null>(null);
  /** The last add. A new object for every press, also for the same adversary. */
  readonly lastAdded = input<BestiaryPick | null>(null);

  readonly environmentsWanted = output<void>();

  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly notesBox = viewChild<ElementRef<HTMLElement>>('notesBox');
  private readonly chooseButton = viewChild.required<ElementRef<HTMLElement>>('chooseButton');

  readonly pointedId = signal<number | null>(null);
  readonly addedId = signal<number | null>(null);
  private readonly notesOpened = signal(false);
  /** Notes that are there always show, and the box stays when they are emptied. */
  readonly showsNotes = computed(() => this.notesOpened() || !!this.draft().description());

  readonly preview = computed<BudgetPreview | null>(() => {
    const pick = this.nextPick();
    if (!pick) return null;
    const { adversary: { name }, count } = pick;
    return { label: count > 1 ? `${count} × ${name}` : name, budget: this.draft().budgetWith()(pick) };
  });

  constructor() {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    inject(DestroyRef).onDestroy(() => clearTimeout(timeout));
    effect(() => {
      const added = this.lastAdded();
      if (!added) return;
      this.addedId.set(added.adversary.id);
      clearTimeout(timeout);
      timeout = setTimeout(() => this.addedId.set(null), ADDED_MS);
      afterNextRender(() => this.showAdded(), { injector: this.injector });
    });
  }

  /**
   * Scrolls the fight's own list and nothing else. `scrollIntoView` would move the page too, from under
   * the finger on "Add", also for a fight that is out of sight.
   */
  private showAdded(): void {
    const body = this.body().nativeElement;
    const row = body.querySelector('.fight__row--added');
    if (!row) return;
    const view = body.getBoundingClientRect();
    const added = row.getBoundingClientRect();
    if (added.top < view.top) body.scrollTop -= view.top - added.top;
    else if (added.bottom > view.bottom) body.scrollTop += Math.min(added.bottom - view.bottom, added.top - view.top);
  }

  focusTitle(): void {
    focusAfterRender(this.title, this.injector);
  }

  openNotes(): void {
    this.notesOpened.set(true);
    focusAfterRender(this.notesBox, this.injector);
  }

  onNotesInput(event: Event): void {
    this.notesOpened.set(true);
    this.draft().description.set((event.target as HTMLTextAreaElement).value);
  }

  removeEnvironment(): void {
    this.draft().setEnvironment(undefined);
    this.chooseButton().nativeElement.focus();
  }
}
