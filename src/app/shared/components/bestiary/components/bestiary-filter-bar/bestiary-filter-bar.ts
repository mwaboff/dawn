import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';

import { SELECTABLE_WEAPON_RANGES, WeaponRange } from '../../../../models/weapon-api.model';
import { ADVERSARY_TYPES, AdversaryTypeKey } from '../../../../utils/battle-points.utils';
import { titleCase } from '../../../../utils/text.utils';
import { TIERS } from '../../../../utils/tier.utils';
import { BestiaryFilters } from '../../bestiary.model';
import { pointsFor } from '../../bestiary.utils';

const TYPES = ADVERSARY_TYPES.map(value => ({ value, label: titleCase(value), points: pointsFor(value) }));
const RANGES = SELECTABLE_WEAPON_RANGES.map(value => ({ value, label: titleCase(value) }));

/** The search box and the filters above the bestiary list. */
@Component({
  selector: 'app-bestiary-filter-bar',
  templateUrl: './bestiary-filter-bar.html',
  styleUrl: './bestiary-filter-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BestiaryFilterBar {
  readonly filters = input.required<BestiaryFilters>();
  readonly hasBudget = input(false);

  readonly filtersChange = output<BestiaryFilters>();
  /** Arrow down in the search box. */
  readonly listEntered = output<void>();

  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');

  readonly tiers = TIERS;
  readonly types = TYPES;
  readonly ranges = RANGES;

  focusSearch(): void {
    this.searchInput().nativeElement.focus();
  }

  onSearchInput(event: Event): void {
    this.change({ search: (event.target as HTMLInputElement).value });
  }

  onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.listEntered.emit();
    } else if (event.key === 'Escape' && this.filters().search) {
      // Only empties the box: a dialog around the list must stay open.
      event.preventDefault();
      event.stopPropagation();
      this.change({ search: '' });
    }
  }

  toggleTier(tier: number): void {
    this.change({ tiers: toggled(this.filters().tiers, tier).sort() });
  }

  toggleType(type: AdversaryTypeKey): void {
    this.change({ types: toggled(this.filters().types, type) });
  }

  onRangeChange(event: Event): void {
    this.change({ range: ((event.target as HTMLSelectElement).value || null) as WeaponRange | null });
  }

  toggleAffordable(): void {
    this.change({ affordable: !this.filters().affordable });
  }

  private change(changes: Partial<BestiaryFilters>): void {
    this.filtersChange.emit({ ...this.filters(), ...changes });
  }
}

function toggled<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter(other => other !== value) : [...values, value];
}
