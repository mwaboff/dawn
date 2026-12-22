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
import { DomainAccess, DomainCardTradeRequest, TradeDisplayPair } from '../../models/level-up-api.model';
import { accessibleCardLevels, selectableDomainCards } from '../../utils/domain-access.utils';
import { canEquipTradeIn } from '../../utils/loadout-limit.utils';
import { isLegalTradeIn } from '../../utils/domain-trade.utils';
import { DomainCardSummary } from '../../../character-sheet/models/character-sheet-view.model';

export interface TradeRow {
  tradedOut: DomainCardSummary[];
  tradedIn: CardData[];
  equipTradedIn: number[];
}

@Component({
  selector: 'app-domain-trade-step',
  imports: [CardSelectionGrid, EntitySelectionGrid, CardSurfaceDirective, NewCardEntry, OwnedCardOptions],
  templateUrl: './domain-trade-step.html',
  styleUrl: './domain-trade-step.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideFlowStep(() => DomainTradeStep)],
})
export class DomainTradeStep implements OnInit, FlowStep {
  private readonly domainService = inject(DomainService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly preferences = inject(PreferencesService);
  readonly isBeta = computed(() => this.preferences.sheetLayout() === 'beta');

  private readonly startButton = viewChild<ElementRef<HTMLElement>>('startButton');
  private readonly giveUpTitle = viewChild<ElementRef<HTMLElement>>('giveUpTitle');
  private readonly receiveTitle = viewChild<ElementRef<HTMLElement>>('receiveTitle');

  readonly characterDomainCards = input.required<DomainCardSummary[]>();
  readonly domainAccess = input.required<DomainAccess[]>();
  readonly newDomainCards = input<CardData[]>([]);
  readonly ownedDomainCardIds = input<number[]>([]);
  /** Cards in the loadout once this level-up's new cards are placed, before any trade. */
  readonly loadoutCardIds = input<number[]>([]);
  readonly maxEquippedDomainCards = input.required<number>();
  readonly initialTradeRow = input<TradeRow | null>(null);
  readonly initialSkipped = input<boolean>(false);
  /** An earlier trade was cancelled because the card it brought in is no longer available. */
  readonly tradeDropped = input<boolean>(false);

  readonly tradesChanged = output<DomainCardTradeRequest[]>();
  readonly tradeDisplayChanged = output<TradeDisplayPair[]>();
  readonly tradeRowChanged = output<TradeRow | null>();
  readonly tradesSkippedChanged = output<boolean>();

  readonly trade = signal<TradeRow>({ tradedOut: [], tradedIn: [], equipTradedIn: [] });
  readonly tradableCards = signal<CardData[]>([]);
  readonly tradableCardsLoading = signal(false);
  readonly tradableCardsError = signal(false);
  readonly skipped = signal(false);

  readonly tradedOutCard = computed<DomainCardSummary | undefined>(() => this.trade().tradedOut[0]);

  readonly canEquipTradedIn = computed(() =>
    canEquipTradeIn(this.loadoutCardIds(), this.tradedOutCard()?.id, this.maxEquippedDomainCards())
  );

  readonly filteredTradableCards = computed(() => {
    const newCardIds = new Set(this.newDomainCards().map(c => c.id));
    const tradedOut = this.tradedOutCard();
    return this.tradableCards().filter(c =>
      !newCardIds.has(c.id) && (c.restricted || isLegalTradeIn(c, tradedOut?.level, this.domainAccess()))
    );
  });

  readonly missing = computed(() =>
    this.trade().tradedOut.length !== this.trade().tradedIn.length ? 'Choose the card you receive to continue.' : null
  );

  ngOnInit(): void {
    const initial = this.initialTradeRow();
    // Trading is optional, so beta keeps it closed until the player starts one.
    const closed = this.isBeta() && !initial?.tradedOut.length;
    if (this.initialSkipped() || closed) {
      this.skipped.set(true);
    } else {
      if (initial) {
        this.trade.set(initial);
      }
    }
    this.loadTradableCards();
  }

  onToggleSkip(): void {
    this.skipped.update(skipped => !skipped);
    this.trade.set({ tradedOut: [], tradedIn: [], equipTradedIn: [] });
    this.tradeRowChanged.emit(null);
    this.tradesChanged.emit([]);
    this.tradeDisplayChanged.emit([]);
    this.tradesSkippedChanged.emit(this.skipped());
  }

  onTradeOpened(): void {
    this.onToggleSkip();
    focusAfterRender(() => this.giveUpTitle(), this.injector);
  }

  onTradeCancelled(): void {
    this.onToggleSkip();
    focusAfterRender(() => this.startButton(), this.injector);
  }

  onTradeInRemoved(): void {
    this.onTradeInSelected([]);
    focusAfterRender(() => this.receiveTitle(), this.injector);
  }

  onToggleTradeOut(card: DomainCardSummary): void {
    if (this.isCardTradedOut(card)) {
      this.trade.set({ tradedOut: [], tradedIn: [], equipTradedIn: [] });
    } else {
      this.trade.update(row => {
        const tradedIn = row.tradedIn.filter(c => isLegalTradeIn(c, card.level, this.domainAccess()));
        return { tradedOut: [card], tradedIn, equipTradedIn: tradedIn.length > 0 ? row.equipTradedIn : [] };
      });
      if (!this.canEquipTradedIn()) {
        this.trade.update(row => ({ ...row, equipTradedIn: [] }));
      }
    }
    this.emitTrades();
  }

  onTradeInSelected(cards: CardData[]): void {
    this.trade.update(row => ({
      ...row,
      tradedIn: cards,
      equipTradedIn: row.equipTradedIn.filter(id => cards.some(c => c.id === id)),
    }));
    this.emitTrades();
  }

  onToggleEquipTradeIn(cardId: number): void {
    this.trade.update(row => {
      const idx = row.equipTradedIn.indexOf(cardId);
      if (idx >= 0) {
        return { ...row, equipTradedIn: row.equipTradedIn.filter(id => id !== cardId) };
      }
      return { ...row, equipTradedIn: [...row.equipTradedIn, cardId] };
    });
    this.emitTrades();
  }

  isCardTradedOut(card: DomainCardSummary): boolean {
    return this.trade().tradedOut.some(c => c.id === card.id);
  }

  isEquipChecked(trade: TradeRow, cardId: number): boolean {
    return trade.equipTradedIn.includes(cardId);
  }

  isTradeValid(trade: TradeRow): boolean {
    return trade.tradedOut.length === 1 && trade.tradedIn.length === 1;
  }

  private emitTrades(): void {
    const t = this.trade();
    this.tradeRowChanged.emit(t);
    if (this.isTradeValid(t)) {
      this.tradesChanged.emit([{
        tradeOutCardIds: t.tradedOut.map(c => c.id),
        tradeInCardIds: t.tradedIn.map(c => c.id),
        equipTradedInCardIds: t.equipTradedIn,
      }]);
      this.tradeDisplayChanged.emit(
        t.tradedOut.map((out, i) => ({
          gaveUpName: out.name,
          receivedName: t.tradedIn[i]?.name ?? '',
        }))
      );
    } else {
      this.tradesChanged.emit([]);
      this.tradeDisplayChanged.emit([]);
    }
  }

  private loadTradableCards(): void {
    const access = this.domainAccess();
    if (access.length === 0) return;

    this.tradableCardsLoading.set(true);
    this.domainService.getDomainCards(access.map(a => a.domainId), 0, 100, accessibleCardLevels(access)).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: cards => {
        this.tradableCards.set(selectableDomainCards(cards, access, this.ownedDomainCardIds()));
        this.tradableCardsLoading.set(false);
      },
      error: () => {
        this.tradableCardsError.set(true);
        this.tradableCardsLoading.set(false);
      },
    });
  }
}
