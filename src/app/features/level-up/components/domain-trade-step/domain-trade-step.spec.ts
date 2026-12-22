import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Component, signal } from '@angular/core';
import { of, throwError } from 'rxjs';

import { DomainTradeStep, TradeRow } from './domain-trade-step';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { DomainService } from '../../../../shared/services/domain.service';
import { PreferencesService } from '../../../../core/services/preferences.service';
import { EntitySelectionGrid } from '../../../../shared/components/entity-selection-grid/entity-selection-grid';
import { CardSelectionGrid } from '../../../../shared/components/card-selection-grid/card-selection-grid';
import { DomainAccess, DomainCardTradeRequest, TradeDisplayPair } from '../../models/level-up-api.model';
import { DomainCardSummary } from '../../../character-sheet/models/character-sheet-view.model';
import { storeSheetLayout } from '../../../../shared/testing/sheet-layout.stub';

const MOCK_CHARACTER_CARDS: DomainCardSummary[] = [
  { id: 1, name: 'Flame Strike', features: [], domainName: 'Arcana', level: 1 },
  { id: 2, name: 'Ice Shield', features: [], domainName: 'Arcana', level: 2 },
  { id: 3, name: 'Healing Light', features: [], domainName: 'Grace', level: 1 },
];

const MOCK_TRADABLE_CARDS: CardData[] = [
  { id: 50, name: 'Lightning Bolt', description: 'Zap', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
  { id: 51, name: 'Stone Wall', description: 'Block', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
];

const mockDomainService = {
  getDomainCards: vi.fn().mockReturnValue(of(MOCK_TRADABLE_CARDS)),
};

@Component({
  template: `
    <app-domain-trade-step
      [characterDomainCards]="characterDomainCards()"
      [domainAccess]="domainAccess()"
      [loadoutCardIds]="loadoutCardIds()"
      [maxEquippedDomainCards]="5"
      [newDomainCards]="newDomainCards()"
      [ownedDomainCardIds]="ownedDomainCardIds()"
      [initialTradeRow]="initialTradeRow()"
      [initialSkipped]="initialSkipped()"
      (tradesChanged)="onTradesChanged($event)"
      (tradeDisplayChanged)="onTradeDisplayChanged($event)"
      (tradeRowChanged)="onTradeRowChanged($event)"
      (tradesSkippedChanged)="onTradesSkippedChanged($event)"
    />
  `,
  imports: [DomainTradeStep],
})
class TestHost {
  characterDomainCards = signal<DomainCardSummary[]>(MOCK_CHARACTER_CARDS);
  domainAccess = signal<DomainAccess[]>([{ domainId: 1, maxLevel: 3 }, { domainId: 2, maxLevel: 3 }]);
  loadoutCardIds = signal<number[]>([]);
  newDomainCards = signal<CardData[]>([]);
  ownedDomainCardIds = signal<number[]>([]);
  initialTradeRow = signal<TradeRow | null>(null);
  initialSkipped = signal(false);

  lastTrades: DomainCardTradeRequest[] | undefined;
  lastTradeDisplayPairs: TradeDisplayPair[] | undefined;
  lastTradeRow: TradeRow | null | undefined;
  lastSkipped: boolean | undefined;

  onTradesChanged(trades: DomainCardTradeRequest[]): void {
    this.lastTrades = trades;
  }

  onTradeDisplayChanged(pairs: TradeDisplayPair[]): void {
    this.lastTradeDisplayPairs = pairs;
  }

  onTradeRowChanged(row: TradeRow | null): void {
    this.lastTradeRow = row;
  }

  onTradesSkippedChanged(skipped: boolean): void {
    this.lastSkipped = skipped;
  }
}

function giveUpFirstCard(fixture: ComponentFixture<TestHost>): void {
  ((fixture.nativeElement as HTMLElement).querySelector('.trade-card-btn') as HTMLButtonElement).click();
  fixture.detectChanges();
}

describe('DomainTradeStep', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  let el: HTMLElement;

  beforeEach(async () => {
    storeSheetLayout('classic');
    mockDomainService.getDomainCards.mockClear();
    mockDomainService.getDomainCards.mockReturnValue(of(MOCK_TRADABLE_CARDS));

    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        { provide: DomainService, useValue: mockDomainService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(el.querySelector('app-domain-trade-step')).toBeTruthy();
  });

  it('should render step instruction', () => {
    const instruction = el.querySelector('.step-instruction');
    expect(instruction?.textContent).toContain('Optionally trade one domain card');
  });

  it('should render trade row by default (not skipped)', () => {
    const row = el.querySelector('.trade-row');
    expect(row).toBeTruthy();
  });

  it('should emit empty trades on skip', () => {
    const skipBtn = el.querySelector('.trade-btn--skip') as HTMLButtonElement;
    skipBtn.click();
    fixture.detectChanges();

    expect(host.lastTrades).toEqual([]);
  });

  it('should show skip message after clicking skip', () => {
    const skipBtn = el.querySelector('.trade-btn--skip') as HTMLButtonElement;
    skipBtn.click();
    fixture.detectChanges();

    const msg = el.querySelector('.skip-message');
    expect(msg?.textContent).toContain('No trades will be made');
  });

  it('should bring trading back after skipping', () => {
    const skipBtn = el.querySelector('.trade-btn--skip') as HTMLButtonElement;
    skipBtn.click();
    fixture.detectChanges();

    skipBtn.click();
    fixture.detectChanges();

    expect(el.querySelector('.trade-row')).toBeTruthy();
    expect(host.lastSkipped).toBe(false);
  });

  it('should say so when the cards to receive fail to load', () => {
    mockDomainService.getDomainCards.mockReturnValue(throwError(() => new Error('down')));
    const failed = TestBed.createComponent(TestHost);
    failed.detectChanges();
    giveUpFirstCard(failed);

    expect((failed.nativeElement as HTMLElement).querySelector('app-card-error')).toBeTruthy();
  });

  it('should render character domain cards as trade-out buttons in trade row', () => {
    const tradeOutBtns = el.querySelectorAll('.trade-card-btn');
    expect(tradeOutBtns.length).toBe(3);
  });

  it('should toggle trade-out card selection', () => {
    const tradeOutBtn = el.querySelector('.trade-card-btn') as HTMLButtonElement;
    tradeOutBtn.click();
    fixture.detectChanges();

    expect(tradeOutBtn.classList.contains('selected')).toBe(true);

    tradeOutBtn.click();
    fixture.detectChanges();

    expect(tradeOutBtn.classList.contains('selected')).toBe(false);
  });

  it('shows a locked look for a restricted character card, not raw fabricated data', () => {
    host.characterDomainCards.set([
      // `name` already holds the safe placeholder text (see `buildRestrictedCardSummary` in
      // character-sheet-view.mapper.ts) -- `domainName` is genuinely absent, matching the wire.
      { id: 1, name: 'Content Not Available', features: [], restricted: true, expansionName: 'Hope & Fear' },
      MOCK_CHARACTER_CARDS[1],
    ]);
    fixture.detectChanges();

    const restrictedBtn = el.querySelector('.trade-card-btn--restricted') as HTMLButtonElement;
    expect(restrictedBtn).toBeTruthy();
    expect(restrictedBtn.querySelector('.trade-card-btn__lock')).toBeTruthy();
    expect(restrictedBtn.querySelector('.trade-card-btn__name')?.textContent).toBe('Content Not Available');
    expect(restrictedBtn.querySelector('.trade-card-btn__meta')).toBeFalsy();
  });

  it('should load tradable cards on init', () => {
    expect(mockDomainService.getDomainCards).toHaveBeenCalledWith([1, 2], 0, 100, [1, 2, 3]);
  });

  it('should emit tradeDisplayChanged with correct pairs', () => {
    const tradeOutBtn = el.querySelector('.trade-card-btn') as HTMLButtonElement;
    tradeOutBtn.click();
    fixture.detectChanges();

    expect(host.lastTradeDisplayPairs).toEqual([]);

    const cardGrid = el.querySelector('app-card-selection-grid');
    expect(cardGrid).toBeTruthy();
  });

  it('should filter out owned cards from tradable cards', () => {
    mockDomainService.getDomainCards.mockClear();
    mockDomainService.getDomainCards.mockReturnValue(of(MOCK_TRADABLE_CARDS));

    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    host.ownedDomainCardIds.set([50]);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    const component = fixture.debugElement.children[0].componentInstance as DomainTradeStep;
    expect(component.tradableCards().length).toBe(1);
    expect(component.tradableCards()[0].name).toBe('Stone Wall');
  });

  it('should exclude newly selected domain cards from tradable cards', () => {
    const component = fixture.debugElement.children[0].componentInstance as DomainTradeStep;
    component.onToggleTradeOut(MOCK_CHARACTER_CARDS[0]);
    expect(component.filteredTradableCards().length).toBe(2);

    host.newDomainCards.set([{ id: 50, name: 'Lightning Bolt', description: 'Zap', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
    fixture.detectChanges();

    expect(component.filteredTradableCards().length).toBe(1);
    expect(component.filteredTradableCards()[0].name).toBe('Stone Wall');
  });

  it('should emit a valid 1-for-1 trade when 1 trade-out and 1 replacement are selected (regression)', () => {
    // Select 1 card to give up
    const tradeOutBtn = el.querySelector('.trade-card-btn') as HTMLButtonElement;
    tradeOutBtn.click();
    fixture.detectChanges();

    expect(host.lastTrades).toEqual([]);

    // Click 1 replacement card in the CardSelectionGrid (maxSelections now === 1)
    const replacementCard = el.querySelector('app-card-selection-grid app-daggerheart-card .card') as HTMLElement;
    expect(replacementCard).toBeTruthy();
    replacementCard.click();
    fixture.detectChanges();

    expect(host.lastTrades).toHaveLength(1);
    expect(host.lastTrades?.[0].tradeOutCardIds).toEqual([1]);
    expect(host.lastTrades?.[0].tradeInCardIds).toHaveLength(1);
    expect(host.lastTradeDisplayPairs).toHaveLength(1);
    expect(host.lastTradeDisplayPairs?.[0].gaveUpName).toBe('Flame Strike');
  });

  describe('one card for one of the same level or lower', () => {
    let step: DomainTradeStep;

    beforeEach(() => {
      mockDomainService.getDomainCards.mockReturnValue(of([
        { id: 60, name: 'Level one', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
        { id: 61, name: 'Level two', description: '', cardType: 'domain', metadata: { domainId: 1, level: 2 } },
        { id: 62, name: 'Level three', description: '', cardType: 'domain', metadata: { domainId: 1, level: 3 } },
      ]));
      fixture = TestBed.createComponent(TestHost);
      host = fixture.componentInstance;
      el = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
      step = fixture.debugElement.children[0].componentInstance as DomainTradeStep;
    });

    it('asks for the card to give up before offering any to receive', () => {
      expect(el.querySelector('.trade-hint')?.textContent).toContain('Choose a card to give up first');
      expect(el.querySelector('app-card-selection-grid')).toBeNull();
    });

    it('only offers cards at or below the level given up', () => {
      step.onToggleTradeOut(MOCK_CHARACTER_CARDS[1]);

      expect(step.filteredTradableCards().map(c => c.id)).toEqual([60, 61]);
    });

    it('replaces the card given up instead of adding a second one', () => {
      step.onToggleTradeOut(MOCK_CHARACTER_CARDS[0]);
      step.onToggleTradeOut(MOCK_CHARACTER_CARDS[1]);

      expect(step.trade().tradedOut.map(c => c.id)).toEqual([2]);
    });

    it('keeps the received card out of a loadout with no free slot', () => {
      host.loadoutCardIds.set([90, 91, 92, 93, 94]);
      step.onToggleTradeOut(MOCK_CHARACTER_CARDS[0]);
      step.onTradeInSelected([step.tradableCards()[0]]);
      fixture.detectChanges();

      expect((el.querySelector('.equip-checkbox input') as HTMLInputElement).disabled).toBe(true);
      expect(el.querySelector('.equip-section')?.textContent).toContain('will go to your vault');
    });

    it('allows equipping when the card given up frees the slot', () => {
      host.loadoutCardIds.set([1, 91, 92, 93, 94]);
      fixture.detectChanges();
      step.onToggleTradeOut(MOCK_CHARACTER_CARDS[0]);

      expect(step.canEquipTradedIn()).toBe(true);
    });

    it('drops the received card when it is too high for the new card given up', () => {
      step.onToggleTradeOut(MOCK_CHARACTER_CARDS[1]);
      step.onTradeInSelected([step.tradableCards()[1]]);
      expect(host.lastTrades).toHaveLength(1);

      step.onToggleTradeOut(MOCK_CHARACTER_CARDS[0]);

      expect(host.lastTrades).toEqual([]);
    });
  });

  describe('rehydration from initialTradeRow', () => {
    it('rehydrates trade state from initialTradeRow on init', () => {
      const hydrated: TradeRow = {
        tradedOut: [MOCK_CHARACTER_CARDS[0]],
        tradedIn: [MOCK_TRADABLE_CARDS[0]],
        equipTradedIn: [],
      };
      const f2 = TestBed.createComponent(TestHost);
      f2.componentInstance.initialTradeRow.set(hydrated);
      f2.detectChanges();

      const component = f2.debugElement.children[0].componentInstance as DomainTradeStep;
      expect(component.trade().tradedOut).toHaveLength(1);
      expect(component.trade().tradedOut[0].id).toBe(1);
      expect(component.trade().tradedIn).toHaveLength(1);
      expect(component.trade().tradedIn[0].id).toBe(50);

      const tradeOutBtn = (f2.nativeElement as HTMLElement).querySelector('.trade-card-btn');
      expect(tradeOutBtn?.classList.contains('selected')).toBe(true);
    });

    it('rehydrates skipped state from initialSkipped on init', () => {
      const f2 = TestBed.createComponent(TestHost);
      f2.componentInstance.initialSkipped.set(true);
      f2.detectChanges();

      const skipMsg = (f2.nativeElement as HTMLElement).querySelector('.skip-message');
      expect(skipMsg?.textContent).toContain('No trades will be made');
    });

    it('prefers initialSkipped over initialTradeRow when both are set (skip wins)', () => {
      const hydrated: TradeRow = {
        tradedOut: [MOCK_CHARACTER_CARDS[0]],
        tradedIn: [],
        equipTradedIn: [],
      };
      const f2 = TestBed.createComponent(TestHost);
      f2.componentInstance.initialTradeRow.set(hydrated);
      f2.componentInstance.initialSkipped.set(true);
      f2.detectChanges();

      const component = f2.debugElement.children[0].componentInstance as DomainTradeStep;
      expect(component.skipped()).toBe(true);
      expect(component.trade().tradedOut).toHaveLength(0);
    });
  });

  describe('beta layout', () => {
    afterEach(() => {
      localStorage.clear();
      document.documentElement.removeAttribute('data-card-theme');
    });

    function setupBeta(): { fixture: ComponentFixture<TestHost>; betaEl: HTMLElement } {
      TestBed.inject(PreferencesService).setSheetLayout('beta');
      const betaFixture = TestBed.createComponent(TestHost);
      betaFixture.detectChanges();
      giveUpFirstCard(betaFixture);
      return { fixture: betaFixture, betaEl: betaFixture.nativeElement as HTMLElement };
    }

    it('renders the "receive" side as an entity selection grid instead of the classic grid', () => {
      const { betaEl } = setupBeta();

      expect(betaEl.querySelector('app-entity-selection-grid')).toBeTruthy();
      expect(betaEl.querySelector('app-card-selection-grid')).toBeNull();
    });

    it('leaves the "give up" side as plain trade-card buttons, unchanged, in beta', () => {
      const { betaEl } = setupBeta();

      expect(betaEl.querySelectorAll('.trade-card-btn').length).toBe(MOCK_CHARACTER_CARDS.length);
    });

    it('scopes the beta grid to a card surface that is dark by default', () => {
      const { betaEl } = setupBeta();

      const surface = betaEl.querySelector('[data-card-theme]');
      expect(surface?.getAttribute('data-card-theme')).toBe('dark');
      expect(surface?.querySelector('app-entity-selection-grid')).toBeTruthy();
    });

    it('leaves classic rendering untouched when sheetLayout is classic', () => {
      giveUpFirstCard(fixture);

      expect(el.querySelector('app-entity-selection-grid')).toBeNull();
      expect(el.querySelector('app-card-selection-grid')).toBeTruthy();
    });

    it('caps the "receive" side beta grid at 2 columns', () => {
      const { fixture } = setupBeta();
      const grid = fixture.debugElement.query(By.directive(EntitySelectionGrid));

      expect((grid.componentInstance as EntitySelectionGrid).columns()).toBe(2);
    });

    it('does not set layout="wide" on the beta grid (columns would lose to it)', () => {
      const { fixture } = setupBeta();
      const grid = fixture.debugElement.query(By.directive(EntitySelectionGrid));

      expect((grid.componentInstance as EntitySelectionGrid).layout()).toBe('default');
    });

    it('keeps the classic "receive" side grid at layout="wide"', () => {
      giveUpFirstCard(fixture);
      const grid = fixture.debugElement.query(By.directive(CardSelectionGrid));

      expect((grid.componentInstance as CardSelectionGrid).layout()).toBe('wide');
    });
  });

  describe('tradeRowChanged output', () => {
    it('emits tradeRowChanged whenever trade state mutates', () => {
      const tradeOutBtn = el.querySelector('.trade-card-btn') as HTMLButtonElement;
      tradeOutBtn.click();
      fixture.detectChanges();

      expect(host.lastTradeRow).not.toBeNull();
      expect(host.lastTradeRow?.tradedOut).toHaveLength(1);
      expect(host.lastTradeRow?.tradedOut[0].id).toBe(1);
    });

    it('emits tradeRowChanged(null) and tradesSkippedChanged(true) on skip', () => {
      const skipBtn = el.querySelector('.trade-btn--skip') as HTMLButtonElement;
      skipBtn.click();
      fixture.detectChanges();

      expect(host.lastTradeRow).toBeNull();
      expect(host.lastSkipped).toBe(true);
    });
  });
});
