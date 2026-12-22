import {
  Component, ElementRef, Injector, input, output, signal, computed, inject, viewChild, DestroyRef, OnInit, ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CardSelectionGrid } from '../../../../shared/components/card-selection-grid/card-selection-grid';
import { EntitySelectionGrid } from '../../../../shared/components/entity-selection-grid/entity-selection-grid';
import { CardSurfaceDirective } from '../../../../shared/directives/card-surface.directive';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { DomainService } from '../../../../shared/services/domain.service';
import { PreferencesService } from '../../../../core/services/preferences.service';
import { FlowStep, provideFlowStep } from '../../../../shared/models/flow-step.model';
import { focusAfterRender } from '../../../../shared/utils/focus.utils';
import { NewCardEntry } from '../new-card-entry/new-card-entry';
import { OwnedCardOptions } from '../owned-card-options/owned-card-options';
import { DomainAccess } from '../../models/level-up-api.model';
import { accessibleCardLevels, selectableDomainCards } from '../../utils/domain-access.utils';
import { LoadoutFit, loadoutFit } from '../../utils/loadout-limit.utils';
import { DomainCardSummary } from '../../../character-sheet/models/character-sheet-view.model';

@Component({
  selector: 'app-domain-card-step',
  imports: [CardSelectionGrid, EntitySelectionGrid, CardSurfaceDirective, NewCardEntry, OwnedCardOptions],
  templateUrl: './domain-card-step.html',
  styleUrl: './domain-card-step.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideFlowStep(() => DomainCardStep)],
})
export class DomainCardStep implements OnInit, FlowStep {
  private readonly domainService = inject(DomainService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly preferences = inject(PreferencesService);
  readonly isBeta = computed(() => this.preferences.sheetLayout() === 'beta');

  private readonly trayTitle = viewChild<ElementRef<HTMLElement>>('trayTitle');

  readonly domainAccess = input.required<DomainAccess[]>();
  readonly equippedDomainCardCount = input.required<number>();
  readonly maxEquippedDomainCards = input.required<number>();
  readonly ownedDomainCardIds = input.required<number[]>();
  readonly equippedDomainCards = input<DomainCardSummary[]>([]);
  readonly targetLevel = input<number | null>(null);
  readonly maxSelections = input<number>(1);
  /** Extra level limits that apply to some of the picks, in words. */
  readonly capNotice = input<string | null>(null);
  /** True when the picks are all made but break the limits `capNotice` describes. */
  readonly picksBreakCap = input<boolean>(false);
  readonly initialCards = input<CardData[]>([]);
  readonly initialEquippedIds = input<number[]>([]);
  readonly initialUnequipId = input<number | undefined>(undefined);

  readonly domainCardsSelected = output<CardData[]>();
  /** Which of the new cards go to the loadout; the rest go to the vault. */
  readonly equippedIdsChanged = output<number[]>();
  readonly unequipCardIdChanged = output<number | undefined>();

  readonly availableCards = signal<CardData[]>([]);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly selectedCards = signal<CardData[]>([]);
  readonly equippedNewIds = signal<number[]>([]);
  readonly unequipCardId = signal<number | undefined>(undefined);
  readonly selectedLevels = signal<Set<number>>(new Set());

  readonly availableLevels = computed(() => {
    const levels = new Set(this.availableCards().map(c => c.metadata?.['level'] as number).filter(l => l != null));
    return [...levels].sort((a, b) => a - b);
  });

  readonly filteredCards = computed(() => {
    const selected = this.selectedLevels();
    if (selected.size === 0) return this.availableCards();
    return this.availableCards().filter(c => {
      const level = c.metadata?.['level'] as number;
      return level != null && selected.has(level);
    });
  });

  readonly selectionCount = computed(() => this.selectedCards().length);

  readonly isSelectionComplete = computed(() => this.selectionCount() >= this.maxSelections() && !this.picksBreakCap());

  readonly freeSlots = computed(() => Math.max(0, this.maxEquippedDomainCards() - this.equippedDomainCardCount()));
  readonly needsUnequip = computed(() => this.fitFor(this.equippedNewIds().length) === 'needs-unequip');
  readonly loadoutFull = computed(() => this.fitFor(this.equippedNewIds().length + 1) === 'too-many');
  readonly someCardsCannotBeEquipped = computed(() =>
    this.loadoutFull() && this.equippedNewIds().length < this.selectionCount()
  );

  readonly emptySlots = computed(() =>
    Array.from({ length: Math.max(0, this.maxSelections() - this.selectionCount()) }, (_, i) => i)
  );

  readonly missing = computed(() => {
    const left = this.emptySlots().length;
    if (left > 0) {
      const more = this.selectionCount() > 0;
      const count = left === 1 ? (more ? 'one more' : 'a') : `${left}${more ? ' more' : ''}`;
      return `Choose ${count} domain card${left === 1 ? '' : 's'} to continue.`;
    }
    if (this.picksBreakCap()) return 'Swap one of your new cards for a lower-level one to continue.';
    const fit = this.fitFor(this.equippedNewIds().length);
    if (fit === 'too-many') return 'Send one of your new cards to the vault to continue.';
    if (fit === 'needs-unequip' && this.unequipCardId() === undefined) return 'Choose a card to move to your vault to continue.';
    return null;
  });

  ngOnInit(): void {
    const initial = this.initialCards();
    if (initial.length > 0) {
      this.selectedCards.set([...initial]);
    }
    this.equippedNewIds.set(this.initialEquippedIds());
    if (this.initialUnequipId()) {
      this.unequipCardId.set(this.initialUnequipId());
    }
    const target = this.targetLevel();
    if (target != null) {
      this.selectedLevels.set(new Set([target]));
    }
    this.loadCards();
  }

  isLevelSelected(level: number): boolean {
    return this.selectedLevels().size === 0 || this.selectedLevels().has(level);
  }

  toggleLevel(level: number): void {
    const current = new Set(this.selectedLevels());
    if (current.has(level)) {
      current.delete(level);
      this.selectedLevels.set(current);
    } else {
      current.add(level);
      this.selectedLevels.set(current);
    }
  }

  selectAllLevels(): void {
    this.selectedLevels.set(new Set());
  }

  get isAllSelected(): boolean {
    return this.selectedLevels().size === 0;
  }

  onCardsSelected(cards: CardData[]): void {
    this.selectedCards.set(cards);
    this.domainCardsSelected.emit(cards);
    const stillPicked = this.equippedNewIds().filter(id => cards.some(c => c.id === id));
    if (stillPicked.length !== this.equippedNewIds().length) this.setEquippedIds(stillPicked);
  }

  onCardRemoved(card: CardData): void {
    this.onCardsSelected(this.selectedCards().filter(c => c.id !== card.id));
    focusAfterRender(() => this.trayTitle(), this.injector);
  }

  loadoutBlocked(cardId: number): string | null {
    return this.loadoutFull() && !this.isEquipped(cardId)
      ? 'Only one card can leave your loadout this level, so this one goes to your vault.'
      : null;
  }

  isEquipped(cardId: number): boolean {
    return this.equippedNewIds().includes(cardId);
  }

  onEquipToggle(cardId: number): void {
    const ids = this.equippedNewIds();
    this.setEquippedIds(ids.includes(cardId) ? ids.filter(id => id !== cardId) : [...ids, cardId]);
  }

  private fitFor(newCardCount: number): LoadoutFit {
    return loadoutFit(newCardCount, this.equippedDomainCardCount(), this.maxEquippedDomainCards());
  }

  private setEquippedIds(ids: number[]): void {
    this.equippedNewIds.set(ids);
    this.equippedIdsChanged.emit(ids);
    if (!this.needsUnequip()) this.clearUnequip();
  }

  private clearUnequip(): void {
    if (this.unequipCardId() === undefined) return;
    this.unequipCardId.set(undefined);
    this.unequipCardIdChanged.emit(undefined);
  }

  onUnequipCard(cardId: number): void {
    this.unequipCardId.set(cardId);
    this.unequipCardIdChanged.emit(cardId);
  }

  private loadCards(): void {
    const access = this.domainAccess();
    if (access.length === 0) return;

    this.loading.set(true);
    this.domainService.getDomainCards(access.map(a => a.domainId), 0, 100, accessibleCardLevels(access)).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: cards => {
        this.availableCards.set(selectableDomainCards(cards, access, this.ownedDomainCardIds()));
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }
}
