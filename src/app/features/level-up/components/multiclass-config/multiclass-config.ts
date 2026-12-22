import { Component, input, output, signal, computed, inject, DestroyRef, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, of, switchMap, tap } from 'rxjs';
import { CardSelectionGrid } from '../../../../shared/components/card-selection-grid/card-selection-grid';
import { SubclassPathSelector } from '../../../../shared/components/subclass-path-selector/subclass-path-selector';
import { CardSurfaceDirective } from '../../../../shared/directives/card-surface.directive';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { SubclassService } from '../../../../shared/services/subclass.service';
import { SubclassPathService } from '../../../../shared/services/subclass-path.service';
import { PreferencesService } from '../../../../core/services/preferences.service';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import { AdvancementChoice, LevelUpOptionsResponse } from '../../models/level-up-api.model';
import { multiclassDomainLevelCap } from '../../utils/domain-access.utils';

interface DomainOption {
  id: number;
  name: string;
}

const NO_NEW_DOMAIN = 'You already have every domain this class offers. Choose another class.';

/** Picks a new class for the Multiclass advancement: a Foundation card, then one of its domains. */
@Component({
  selector: 'app-multiclass-config',
  imports: [NgTemplateOutlet, CardSelectionGrid, SubclassPathSelector, CardSurfaceDirective],
  templateUrl: './multiclass-config.html',
  styleUrl: './multiclass-config.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MulticlassConfig implements OnInit {
  private readonly subclassService = inject(SubclassService);
  private readonly subclassPathService = inject(SubclassPathService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheetLayout = inject(PreferencesService).sheetLayout;
  readonly isBeta = computed(() => this.sheetLayout() === 'beta');

  readonly characterSheet = input.required<CharacterSheetView>();
  readonly levelUpOptions = input.required<LevelUpOptionsResponse>();
  readonly initialChoice = input<AdvancementChoice>();

  readonly choiceChanged = output<AdvancementChoice>();

  private readonly paths = signal<CardData[]>([]);
  private readonly cards = signal<CardData[]>([]);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly classFilter = signal<string | null>(null);
  private readonly selectedCardId = signal<number | undefined>(undefined);
  readonly selectedDomainId = signal<number | undefined>(undefined);

  readonly selectedCard = computed(() => this.cards().find(c => c.id === this.selectedCardId()));

  readonly availableClasses = computed(() => {
    const names = this.cards().map(c => c.metadata?.['associatedClassName'] as string).filter(Boolean);
    return [...new Set(names)].sort();
  });

  readonly filteredCards = computed(() => {
    const filter = this.classFilter();
    return filter ? this.cards().filter(c => c.metadata?.['associatedClassName'] === filter) : this.cards();
  });

  readonly domainOptions = computed<DomainOption[]>(() => {
    const card = this.selectedCard();
    return card ? this.newDomainsFor(card) : [];
  });

  readonly selectedDomainName = computed(() =>
    this.domainOptions().find(d => d.id === this.selectedDomainId())?.name
  );

  readonly domainPrompt = computed(() => `Choose a domain from ${this.selectedCard()?.metadata?.['associatedClassName']}`);

  /** Read out as the choice moves on, in place of the whole chooser. */
  readonly domainStatus = computed(() => {
    if (!this.selectedCard()) return '';
    if (this.domainOptions().length === 0) return NO_NEW_DOMAIN;
    const domain = this.selectedDomainName();
    return domain ? `Your new domain is ${domain}` : this.domainPrompt();
  });

  readonly noNewDomain = NO_NEW_DOMAIN;

  readonly domainLevelCap = computed(() => multiclassDomainLevelCap(this.levelUpOptions().nextLevel));

  ngOnInit(): void {
    this.selectedCardId.set(this.initialChoice()?.subclassCardId);
    this.selectedDomainId.set(this.initialChoice()?.multiclassDomainId);
    this.loadCards();
  }

  onCardSelected(card: CardData): void {
    const domains = this.newDomainsFor(card);
    const current = domains.find(d => d.id === this.selectedDomainId());
    const onlyOption = domains.length === 1 ? domains[0] : undefined;

    this.selectedCardId.set(card.id);
    this.selectedDomainId.set((current ?? onlyOption)?.id);
    this.emitChoice();
  }

  onDomainSelected(domainId: number): void {
    this.selectedDomainId.set(domainId);
    this.emitChoice();
  }

  private emitChoice(): void {
    this.choiceChanged.emit({
      type: 'MULTICLASS',
      subclassCardId: this.selectedCardId(),
      multiclassDomainId: this.selectedDomainId(),
    });
  }

  private newDomainsFor(card: CardData): DomainOption[] {
    const path = this.paths().find(p => p.id === card.metadata?.['subclassPathId']);
    const domains = (path?.metadata?.['associatedDomains'] ?? []) as DomainOption[];
    const owned = this.levelUpOptions().accessibleDomainIds;
    return domains.filter(d => !owned.includes(d.id));
  }

  private loadCards(): void {
    const ownedClassIds = new Set(this.characterSheet().subclassCards.map(c => c.associatedClassId));

    this.subclassPathService.getSubclassPaths().pipe(
      tap(paths => this.paths.set(paths)),
      switchMap(paths => {
        const classIds = [...new Set(paths.map(p => p.metadata?.['associatedClassId'] as number | undefined))]
          .filter((id): id is number => id != null && !ownedClassIds.has(id));
        return classIds.length > 0
          ? forkJoin(classIds.map(id => this.subclassService.getSubclasses(id)))
          : of([]);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: results => {
        this.cards.set(results.flat());
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }
}
