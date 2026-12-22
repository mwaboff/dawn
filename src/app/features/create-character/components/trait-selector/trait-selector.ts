import { Component, signal, computed, output, input, effect, ChangeDetectionStrategy } from '@angular/core';

import { FlowStep, provideFlowStep } from '../../../../shared/models/flow-step.model';
import {
  TRAITS,
  TraitInfo,
  TRAIT_VALUE_POOL,
  TraitAssignments,
  TraitKey,
  INITIAL_ASSIGNMENTS,
  suggestedTraitsFor,
} from '../../models/trait.model';

@Component({
  selector: 'app-trait-selector',
  templateUrl: './trait-selector.html',
  styleUrl: './trait-selector.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideFlowStep(() => TraitSelector)],
})
export class TraitSelector implements FlowStep {
  readonly initialAssignments = input<TraitAssignments | null>(null);
  readonly selectedClassName = input<string | null>(null);
  /** `'beta'` draws each trait like the badge on the character sheet, six in a row. */
  readonly cardFormat = input<'classic' | 'beta'>('classic');
  readonly traitsChanged = output<TraitAssignments>();

  readonly traits: TraitInfo[] = TRAITS;

  private readonly assignments = signal<TraitAssignments>({ ...INITIAL_ASSIGNMENTS });

  constructor() {
    effect(() => {
      const initial = this.initialAssignments();
      if (initial) {
        this.assignments.set(initial);
      }
    });
  }

  readonly traitAssignments = this.assignments.asReadonly();

  readonly isComplete = computed(() =>
    Object.values(this.assignments()).every((v) => v !== null),
  );

  readonly missing = computed<string | null>(() => {
    const unassigned = this.traits.filter(trait => this.getAssignment(trait.key) === null);
    if (unassigned.length === 0) return null;
    if (unassigned.length === 1) return `Give ${unassigned[0].name} a value to continue.`;
    return `Give ${unassigned.length === this.traits.length ? 'all' : 'the other'} ${unassigned.length} traits a value to continue.`;
  });

  readonly suggestedAssignments = computed(() => suggestedTraitsFor(this.selectedClassName()));

  readonly hasAnyAssignment = computed(() =>
    Object.values(this.assignments()).some((v) => v !== null),
  );

  readonly availableValues = computed(() => {
    const pool = [...TRAIT_VALUE_POOL];
    for (const val of Object.values(this.assignments())) {
      if (val !== null) {
        const idx = pool.indexOf(val);
        if (idx !== -1) pool.splice(idx, 1);
      }
    }
    return pool;
  });

  getAssignment(key: TraitKey): number | null {
    return this.assignments()[key];
  }

  formatValue(v: number | null): string {
    if (v === null) return '';
    return v > 0 ? `+${v}` : `${v}`;
  }

  onSelectChange(event: Event, key: TraitKey): void {
    const val = (event.target as HTMLSelectElement).value;
    this.updateAssignment(key, val === '' ? null : parseInt(val, 10));
  }

  clearAll(): void {
    this.assignments.set({ ...INITIAL_ASSIGNMENTS });
    this.emitChange();
  }

  // Set as a whole rather than per trait: updateAssignment rejects values the pool no longer has
  // free, so applying a spread one trait at a time would drop values partway through.
  applySuggested(): void {
    const suggested = this.suggestedAssignments();
    if (!suggested) return;
    this.assignments.set({ ...suggested });
    this.emitChange();
  }

  /** Each value once, though the pool holds some twice, so a menu can follow its options by value. */
  getSelectableValues(key: TraitKey): number[] {
    const available = this.availableValues();
    const current = this.assignments()[key];
    const all = current !== null ? [...available, current] : [...available];
    return [...new Set(all)].sort((a, b) => b - a);
  }

  private updateAssignment(key: TraitKey, value: number | null): void {
    if (value !== null) {
      const available = this.availableValues();
      const current = this.assignments()[key];
      const checkPool = current !== null ? [...available, current] : available;
      if (!checkPool.includes(value)) return;
    }
    this.assignments.set({ ...this.assignments(), [key]: value });
    this.emitChange();
  }

  private emitChange(): void {
    this.traitsChanged.emit(this.assignments());
  }
}
