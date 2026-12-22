import { Component, input, output, signal, computed, inject, DestroyRef, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { CardSelectionGrid } from '../../../../shared/components/card-selection-grid/card-selection-grid';
import { SubclassPathSelector } from '../../../../shared/components/subclass-path-selector/subclass-path-selector';
import { CardSurfaceDirective } from '../../../../shared/directives/card-surface.directive';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { SubclassService } from '../../../../shared/services/subclass.service';
import { PreferencesService } from '../../../../core/services/preferences.service';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import { AdvancementChoice } from '../../models/level-up-api.model';

/** Picks the next card on one of the character's subclass paths for an Upgrade Subclass advancement. */
@Component({
  selector: 'app-subclass-upgrade-config',
  imports: [CardSelectionGrid, SubclassPathSelector, CardSurfaceDirective],
  templateUrl: './subclass-upgrade-config.html',
  styleUrl: './subclass-upgrade-config.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubclassUpgradeConfig implements OnInit {
  private readonly subclassService = inject(SubclassService);
  private readonly destroyRef = inject(DestroyRef);
  readonly sheetLayout = inject(PreferencesService).sheetLayout;

  readonly characterSheet = input.required<CharacterSheetView>();
  readonly choice = input<AdvancementChoice>();
  /** Upgrade picks made before this one in the same level-up, which this one builds on. */
  readonly earlierUpgrades = input<AdvancementChoice[]>([]);

  readonly choiceChanged = output<AdvancementChoice>();

  readonly cards = signal<CardData[]>([]);
  readonly loading = signal(false);
  readonly error = signal(false);

  readonly selectedCard = computed(() => this.cards().find(c => c.id === this.choice()?.subclassCardId));

  readonly waitingForEarlierUpgrade = computed(() =>
    this.earlierUpgrades().some(u => u.subclassCardId == null)
  );

  readonly ownedCardIds = computed(() => [
    ...this.characterSheet().subclassCards.map(c => c.id),
    ...this.earlierUpgrades().flatMap(u => u.subclassCardId ?? []),
  ]);

  ngOnInit(): void {
    const owned = this.characterSheet().subclassCards;
    const classIds = [...new Set(owned.map(c => c.associatedClassId))].filter((id): id is number => id != null);
    if (classIds.length === 0) return;

    const pathNames = new Set(owned.map(c => c.subclassPathName).filter(Boolean));
    this.loading.set(true);
    forkJoin(classIds.map(id => this.subclassService.getSubclasses(id)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: results => {
          this.cards.set(results.flat().filter(c => pathNames.has(c.metadata?.['subclassPathName'] as string)));
          this.loading.set(false);
        },
        error: () => {
          this.error.set(true);
          this.loading.set(false);
        },
      });
  }

  onCardSelected(card: CardData): void {
    this.choiceChanged.emit({ type: 'UPGRADE_SUBCLASS', subclassCardId: card.id });
  }
}
