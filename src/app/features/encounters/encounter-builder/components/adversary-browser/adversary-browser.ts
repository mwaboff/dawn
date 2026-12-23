import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { catchError, distinctUntilChanged, of, switchMap, tap, timer } from 'rxjs';

import { AdversaryCard } from '../../../../../shared/components/adversary-card/adversary-card';
import { AdversaryData } from '../../../../../shared/components/adversary-card/adversary-card.model';
import { EntityCard } from '../../../../../shared/components/entity-card/entity-card';
import { EntityCardData } from '../../../../../shared/components/entity-card/entity-card.model';
import { adversaryToEntityCard } from '../../../../../shared/mappers/adversary-data-to-entity-card.mapper';
import { CardSkeleton } from '../../../../../shared/components/card-skeleton/card-skeleton';
import { CardError } from '../../../../../shared/components/card-error/card-error';
import { CardSurfaceDirective } from '../../../../../shared/directives/card-surface.directive';
import { PaginationControls } from '../../../../../shared/components/pagination-controls/pagination-controls';
import { AdversaryService } from '../../../../../shared/services/adversary.service';
import { AdversaryTypeKey } from '../../../../../shared/utils/battle-points.utils';
import { AdversaryFilters } from '../../../../../shared/models/adversary-api.model';
import { PreferencesService } from '../../../../../core/services/preferences.service';

const TIER_OPTIONS = [1, 2, 3, 4] as const;
const PAGE_SIZE = 12;
/** How long the clicked Add button shows its checkmark before reverting to "+". */
const ADD_FLASH_MS = 1200;

const TYPE_OPTIONS: readonly { value: AdversaryTypeKey; label: string }[] = [
  { value: 'MINION', label: 'Minion' },
  { value: 'SOCIAL', label: 'Social' },
  { value: 'SUPPORT', label: 'Support' },
  { value: 'HORDE', label: 'Horde' },
  { value: 'RANGED', label: 'Ranged' },
  { value: 'SKULK', label: 'Skulk' },
  { value: 'STANDARD', label: 'Standard' },
  { value: 'LEADER', label: 'Leader' },
  { value: 'BRUISER', label: 'Bruiser' },
  { value: 'SOLO', label: 'Solo' },
];

/**
 * Catalog browser for the encounter builder: name search, multi-tier + type filters, paging, and an
 * "Add" action per card. Doesn't know anything about the roster it's feeding -- it just emits
 * the adversary the GM picked and lets the parent decide what an instance costs.
 */
@Component({
  selector: 'app-adversary-browser',
  templateUrl: './adversary-browser.html',
  styleUrl: './adversary-browser.css',
  imports: [AdversaryCard, EntityCard, CardSkeleton, CardError, PaginationControls, CardSurfaceDirective, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdversaryBrowser {
  private readonly adversaryService = inject(AdversaryService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly preferencesService = inject(PreferencesService);

  readonly sheetLayout = this.preferencesService.sheetLayout;

  readonly adversaryAdded = output<AdversaryData>();

  readonly tierOptions = TIER_OPTIONS;
  readonly typeOptions = TYPE_OPTIONS;

  readonly searchTerm = signal('');
  readonly selectedTiers = signal<number[]>([]);
  readonly selectedType = signal<AdversaryTypeKey | ''>('');
  readonly page = signal(0);

  readonly adversaries = signal<AdversaryData[]>([]);
  readonly totalPages = signal(0);
  readonly loading = signal(true);
  readonly error = signal(false);

  /** Id of the adversary whose Add button is showing its "just added" checkmark, if any. */
  readonly justAddedId = signal<number | null>(null);
  private addFlashTimeout?: ReturnType<typeof setTimeout>;

  private readonly query = computed<AdversaryFilters>(() => {
    const tiers = this.selectedTiers();
    return {
      tier: tiers.length ? tiers : undefined,
      adversaryType: this.selectedType() || undefined,
      name: this.searchTerm().trim() || undefined,
      page: this.page(),
      size: PAGE_SIZE,
    };
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.addFlashTimeout));

    toObservable(this.query)
      .pipe(
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        // A newer filter or search drops the older request at once, then waits for typing to pause.
        switchMap(query =>
          timer(250).pipe(
            tap(() => {
              this.loading.set(true);
              this.error.set(false);
            }),
            switchMap(() =>
              this.adversaryService.getAdversaries(query).pipe(
                catchError(() => {
                  this.error.set(true);
                  return of(null);
                }),
              ),
            ),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(result => {
        if (result) {
          this.adversaries.set(result.adversaries);
          this.totalPages.set(result.totalPages);
        }
        this.loading.set(false);
      });
  }

  onAdd(adversary: AdversaryData): void {
    this.adversaryAdded.emit(adversary);

    clearTimeout(this.addFlashTimeout);
    this.justAddedId.set(adversary.id);
    this.addFlashTimeout = setTimeout(() => this.justAddedId.set(null), ADD_FLASH_MS);
  }

  entityCard(adversary: AdversaryData): EntityCardData {
    return adversaryToEntityCard(adversary);
  }

  isTierSelected(tier: number): boolean {
    return this.selectedTiers().includes(tier);
  }

  onSearchInput(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
    this.page.set(0);
  }

  toggleTier(tier: number): void {
    this.selectedTiers.update(tiers => (tiers.includes(tier) ? tiers.filter(t => t !== tier) : [...tiers, tier]));
    this.page.set(0);
  }

  onTypeChange(event: Event): void {
    this.selectedType.set((event.target as HTMLSelectElement).value as AdversaryTypeKey | '');
    this.page.set(0);
  }

  onPageChange(page: number): void {
    this.page.set(page);
  }
}
