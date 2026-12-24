import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import { BattleBudget, ELITE_ADVERSARY_TYPES } from '../../../../../shared/utils/battle-points.utils';
import { FightRow } from '../../fight.model';

interface Segment {
  key: string;
  adversaryId: number | null;
  points: number;
  kind: 'elite' | 'minion' | 'standard' | 'hidden';
}

/** What the next add would make of the budget. */
export interface BudgetPreview {
  /** What would be added, such as "4 Cult Initiate". */
  label: string;
  budget: BattleBudget;
}

export function leftLabel(left: number): string {
  if (left === 0) return 'On budget';
  return left > 0 ? `${left} left` : `${-left} over`;
}

/** Points spent and left, as numbers and as a bar with a piece for each adversary or group of Minions. */
@Component({
  selector: 'app-battle-point-meter',
  templateUrl: './battle-point-meter.html',
  styleUrl: './battle-point-meter.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.meter--compact]': 'compact()' },
})
export class BattlePointMeter {
  readonly rows = input.required<readonly FightRow[]>();
  readonly budget = input.required<BattleBudget>();
  readonly preview = input<BudgetPreview | null>(null);
  /** Only the bar, without points in its pieces. */
  readonly compact = input(false);
  /** The adversary pointed at, here or in its row. */
  readonly pointedId = model<number | null>(null);

  readonly leftLabel = leftLabel;

  readonly segments = computed<Segment[]>(() => {
    const segments = this.rows().flatMap(row => segmentsOf(row));
    const known = segments.reduce((sum, segment) => sum + segment.points, 0);
    const hidden = this.budget().spent - known;
    return hidden > 0 ? [...segments, { key: 'hidden', adversaryId: null, points: hidden, kind: 'hidden' }] : segments;
  });

  readonly ghostPoints = computed(() => Math.max(0, (this.preview()?.budget.spent ?? 0) - this.budget().spent));
  /** Where the budget ends. The preview can move it. */
  readonly limit = computed(() => Math.max(0, this.preview()?.budget.suggested ?? this.budget().suggested));
  private readonly filled = computed(() => this.budget().spent + this.ghostPoints());
  private readonly length = computed(() => Math.max(this.limit(), this.filled(), 1));
  readonly isOver = computed(() => this.filled() > this.limit());

  percent(points: number): number {
    return (points / this.length()) * 100;
  }
}

function segmentsOf({ adversary, type, copies, points }: FightRow): Segment[] {
  if (!points || !type) return [];
  const minions = type === 'MINION';
  const count = minions ? points : copies.length;
  return Array.from({ length: count }, (_, index) => ({
    key: `${adversary.id}-${index}`,
    adversaryId: adversary.id,
    points: points / count,
    kind: minions ? 'minion' : ELITE_ADVERSARY_TYPES.has(type) ? 'elite' : 'standard',
  }));
}
