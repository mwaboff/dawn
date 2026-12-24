import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AdversaryCard } from '../../../adversary-card/adversary-card';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { signed } from '../../../../utils/signed.utils';
import { titleCase } from '../../../../utils/text.utils';
import { AddProgress, BestiaryMatch, PointsLeftWith } from '../../bestiary.model';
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
  /** Only for a host where adding takes a moment. See `Bestiary.addProgress`. */
  readonly progress = input<AddProgress>();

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
    const modifier = attackModifier == null ? '' : signed(attackModifier);
    return [`${modifier} ${titleCase(attackRange)}`.trim(), damage?.notation].filter(Boolean).join(', ') || '–';
  });
  readonly addLabel = computed(() => {
    const { count } = this.entry();
    return count > 1 ? `Add ${count}` : 'Add';
  });

  /** Where every press is a request of its own, a held Enter must not send one after another. */
  onKeydown(event: KeyboardEvent): void {
    if (this.progress()) ignoreHeldEnter(event);
  }
}
