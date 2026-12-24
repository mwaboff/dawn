import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AdversaryCard } from '../../../adversary-card/adversary-card';
import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { titleCase } from '../../../../utils/text.utils';
import { AddState, BestiaryMatch, PointsLeftWith } from '../../bestiary.model';
import { pointsLabel } from '../../bestiary.utils';

/** One adversary: what a GM chooses by, a button to add it, and its stat block when open. */
@Component({
  selector: 'app-bestiary-row',
  templateUrl: './bestiary-row.html',
  styleUrl: './bestiary-row.css',
  imports: [AdversaryCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BestiaryRow {
  readonly entry = input.required<BestiaryMatch>();
  readonly open = input(false);
  /** The list is one tab stop: arrow keys move from row to row. */
  readonly tabbable = input(false);
  /** How many of this adversary the fight holds. */
  readonly inFight = input(0);
  readonly pointsLeftWith = input<PointsLeftWith>();
  readonly justAdded = input(false);
  /** Only for a host where adding takes a moment. See `Bestiary.addStates`. */
  readonly addState = input<AddState>();

  /** The button that was pressed. */
  readonly toggled = output<HTMLElement>();
  readonly added = output<void>();

  readonly adversary = computed(() => this.entry().adversary);
  readonly id = computed(() => `bestiary-${this.adversary().id}`);
  readonly kind = computed(() => `${titleCase(this.entry().type)}, tier ${this.adversary().tier}`);
  readonly cost = computed(() => {
    const over = -(this.pointsLeftWith()?.(this.entry()) ?? 0);
    return { label: pointsLabel(this.entry().points), over: Math.max(over, 0) };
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
  readonly problem = computed(() => {
    if (this.addState() === 'failed') return 'Not added';
    return this.addState() === 'unknown' ? 'Not known whether added' : '';
  });

  protected readonly ignoreHeldEnter = ignoreHeldEnter;

  /** Where it takes a moment, a double click or a second press meanwhile doesn't ask twice. */
  onAdd(event: MouseEvent): void {
    const state = this.addState();
    if (state && (state === 'adding' || isSecondClick(event))) return;
    this.added.emit();
  }
}
