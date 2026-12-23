import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';

import { AdversaryCard } from '../../../adversary-card/adversary-card';
import { titleCase } from '../../../../utils/text.utils';
import { BestiaryEntry } from '../../bestiary.model';
import { pointsLabel } from '../../bestiary.utils';

const ADDED_CHECK_MS = 1200;

/** One adversary: what a GM chooses by, a button to add it, and its stat block when open. */
@Component({
  selector: 'app-bestiary-row',
  templateUrl: './bestiary-row.html',
  styleUrl: './bestiary-row.css',
  imports: [AdversaryCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BestiaryRow {
  private readonly announcer = inject(LiveAnnouncer);

  readonly entry = input.required<BestiaryEntry>();
  readonly open = input(false);
  /** The list is one tab stop: arrow keys move from row to row. */
  readonly tabbable = input(false);
  /** How many of this adversary the fight holds. */
  readonly inFight = input(0);
  readonly pointsLeft = input<number>();

  /** The button that was pressed. */
  readonly toggled = output<HTMLElement>();
  readonly added = output<void>();

  readonly adversary = computed(() => this.entry().adversary);
  readonly id = computed(() => `bestiary-${this.adversary().id}`);
  readonly kind = computed(() => `${titleCase(this.entry().type)}, tier ${this.adversary().tier}`);
  readonly cost = computed(() => {
    const { points } = this.entry();
    const over = points - (this.pointsLeft() ?? points);
    return { label: pointsLabel(points), over: Math.max(over, 0) };
  });
  readonly thresholds = computed(() => {
    const { majorThreshold, severeThreshold } = this.adversary();
    // A Minion has none, because any damage defeats it.
    if (this.entry().type === 'MINION') return 'Any hit';
    return majorThreshold ? `${majorThreshold} / ${severeThreshold ?? '–'}` : 'None';
  });
  readonly attack = computed(() => {
    const { attackModifier, attackRange, damage } = this.adversary();
    const modifier = attackModifier == null ? '' : attackModifier < 0 ? `${attackModifier}` : `+${attackModifier}`;
    return [`${modifier} ${titleCase(attackRange)}`.trim(), damage?.notation].filter(Boolean).join(', ') || '–';
  });
  readonly addLabel = computed(() => {
    const { count } = this.entry();
    return count > 1 ? `Add ${count}` : 'Add';
  });

  readonly justAdded = signal(false);
  private addPressed = false;
  private checkTimeout?: ReturnType<typeof setTimeout>;

  constructor() {
    let before = 0;
    effect(() => {
      const now = this.inFight();
      if (this.addPressed && now > before) this.showAdded(now);
      before = now;
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.checkTimeout));
  }

  onAdd(): void {
    this.addPressed = true;
    this.added.emit();
  }

  /** Waits for the fight to hold it, because adding can fail. */
  private showAdded(inFight: number): void {
    this.addPressed = false;
    this.announcer.announce(`Added ${this.adversary().name}. ${inFight} in fight.`);
    this.justAdded.set(true);
    clearTimeout(this.checkTimeout);
    this.checkTimeout = setTimeout(() => this.justAdded.set(false), ADDED_CHECK_MS);
  }
}
