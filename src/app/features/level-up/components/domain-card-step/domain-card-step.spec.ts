import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Component, signal } from '@angular/core';
import { of, throwError } from 'rxjs';

import { DomainCardStep } from './domain-card-step';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { DomainService } from '../../../../shared/services/domain.service';
import { PreferencesService } from '../../../../core/services/preferences.service';
import { EntitySelectionGrid } from '../../../../shared/components/entity-selection-grid/entity-selection-grid';
import { CardSelectionGrid } from '../../../../shared/components/card-selection-grid/card-selection-grid';
import { DomainAccess } from '../../models/level-up-api.model';
import { DomainCardSummary } from '../../../character-sheet/models/character-sheet-view.model';
import { FLOW_STEP } from '../../../../shared/models/flow-step.model';
import { storeSheetLayout } from '../../../../shared/testing/sheet-layout.stub';

const MOCK_DOMAIN_CARDS: CardData[] = [
  { id: 10, name: 'Flame Strike', description: 'Fire spell', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
  { id: 11, name: 'Ice Shield', description: 'Ice defense', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
  { id: 12, name: 'Shadow Step', description: 'Move through shadows', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
];

const MOCK_DOMAIN_CARDS_WITH_LEVELS: CardData[] = [
  { id: 11, name: 'Ice Shield', description: 'Ice defense', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
  { id: 12, name: 'Shadow Step', description: 'Move through shadows', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
  { id: 13, name: 'Flame Burst', description: 'Fire burst', cardType: 'domain', metadata: { domainId: 1, level: 2 } },
  { id: 14, name: 'Stone Wall', description: 'Earth defense', cardType: 'domain', metadata: { domainId: 1, level: 3 } },
];

const MOCK_EQUIPPED: DomainCardSummary[] = [
  { id: 20, name: 'Healing Light', features: [], domainName: 'Grace', level: 1 },
  { id: 21, name: 'War Cry', features: [], domainName: 'Valor', level: 2 },
];

const mockDomainService = {
  getDomainCards: vi.fn().mockReturnValue(of(MOCK_DOMAIN_CARDS)),
};

@Component({
  template: `
    <app-domain-card-step
      [domainAccess]="domainAccess()"
      [capNotice]="capNotice()"
      [picksBreakCap]="picksBreakCap()"
      [equippedDomainCardCount]="equippedDomainCardCount()"
      [maxEquippedDomainCards]="maxEquippedDomainCards()"
      [ownedDomainCardIds]="ownedDomainCardIds()"
      [equippedDomainCards]="equippedDomainCards()"
      [maxSelections]="maxSelections()"
      [initialCards]="initialCards()"
      [initialEquippedIds]="initialEquippedIds()"
      [initialUnequipId]="initialUnequipId()"
      [targetLevel]="targetLevel()"
      (domainCardsSelected)="onCardsSelected($event)"
      (equippedIdsChanged)="onEquippedIdsChanged($event)"
      (unequipCardIdChanged)="onUnequipChanged($event)"
    />
  `,
  imports: [DomainCardStep],
})
class TestHost {
  domainAccess = signal<DomainAccess[]>([{ domainId: 1, maxLevel: 3 }, { domainId: 2, maxLevel: 3 }]);
  capNotice = signal<string | null>(null);
  picksBreakCap = signal(false);
  equippedDomainCardCount = signal(2);
  maxEquippedDomainCards = signal(3);
  ownedDomainCardIds = signal<number[]>([10]);
  equippedDomainCards = signal<DomainCardSummary[]>(MOCK_EQUIPPED);
  maxSelections = signal(1);
  initialCards = signal<CardData[]>([]);
  initialEquippedIds = signal<number[]>([]);
  initialUnequipId = signal<number | undefined>(undefined);
  targetLevel = signal<number | null>(null);

  lastSelectedCards: CardData[] = [];
  lastEquippedIds: number[] | undefined;
  lastUnequipId: number | undefined | null = null;

  onCardsSelected(cards: CardData[]): void { this.lastSelectedCards = cards; }
  onEquippedIdsChanged(ids: number[]): void { this.lastEquippedIds = ids; }
  onUnequipChanged(id: number | undefined): void { this.lastUnequipId = id; }
}

describe('DomainCardStep', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  let el: HTMLElement;

  beforeEach(async () => {
    // These tests assert on the classic layout, which PreferencesService resolves from localStorage
    // at construction. Beta is the default, so store an explicit classic choice rather than relying
    // on whatever ran before this file in the worker to have left storage in a particular state.
    localStorage.clear();
    storeSheetLayout('classic');
    mockDomainService.getDomainCards.mockClear();
    mockDomainService.getDomainCards.mockReturnValue(of(MOCK_DOMAIN_CARDS));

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
    expect(el.querySelector('app-domain-card-step')).toBeTruthy();
  });

  it('should load domain cards on init', () => {
    expect(mockDomainService.getDomainCards).toHaveBeenCalledWith([1, 2], 0, 100, [1, 2, 3]);
  });

  it('should filter out owned cards', () => {
    const cards = el.querySelectorAll('app-daggerheart-card');
    expect(cards.length).toBe(2);
  });

  it('should not load cards when no domains are accessible', () => {
    mockDomainService.getDomainCards.mockClear();

    const freshFixture = TestBed.createComponent(TestHost);
    freshFixture.componentInstance.domainAccess.set([]);
    freshFixture.detectChanges();

    expect(mockDomainService.getDomainCards).not.toHaveBeenCalled();
  });

  it('should say so when the cards fail to load', () => {
    mockDomainService.getDomainCards.mockReturnValue(throwError(() => new Error('down')));
    const failed = TestBed.createComponent(TestHost);
    failed.detectChanges();

    expect((failed.nativeElement as HTMLElement).querySelector('app-card-error')).toBeTruthy();
  });

  it('should emit domainCardsSelected when a card is clicked', () => {
    const cardButton = el.querySelector('app-daggerheart-card .card') as HTMLElement;
    cardButton.click();
    fixture.detectChanges();

    expect(host.lastSelectedCards.length).toBe(1);
  });

  it('should show equip section after card is selected', () => {
    const cardButton = el.querySelector('app-daggerheart-card .card') as HTMLElement;
    cardButton.click();
    fixture.detectChanges();

    const equipSection = el.querySelector('.equip-section');
    expect(equipSection).toBeTruthy();
  });

  it('should emit the new card when it is equipped', () => {
    const cardButton = el.querySelector('app-daggerheart-card .card') as HTMLElement;
    cardButton.click();
    fixture.detectChanges();

    const checkbox = el.querySelector('.equip-toggle input') as HTMLInputElement;
    checkbox.click();
    fixture.detectChanges();

    expect(host.lastEquippedIds).toEqual([11]);
  });

  it('should show unequip list when at max equipped and equip is toggled on', () => {
    host.equippedDomainCardCount.set(3);
    host.maxEquippedDomainCards.set(3);
    fixture.detectChanges();

    const cardButton = el.querySelector('app-daggerheart-card .card') as HTMLElement;
    cardButton.click();
    fixture.detectChanges();

    const checkbox = el.querySelector('.equip-toggle input') as HTMLInputElement;
    checkbox.click();
    fixture.detectChanges();

    const unequipSection = el.querySelector('.unequip-section');
    expect(unequipSection).toBeTruthy();

    const unequipCards = el.querySelectorAll('.unequip-card');
    expect(unequipCards.length).toBe(2);
  });

  it('should emit unequipCardIdChanged when unequip card is clicked', () => {
    host.equippedDomainCardCount.set(3);
    host.maxEquippedDomainCards.set(3);
    fixture.detectChanges();

    const cardButton = el.querySelector('app-daggerheart-card .card') as HTMLElement;
    cardButton.click();
    fixture.detectChanges();

    const checkbox = el.querySelector('.equip-toggle input') as HTMLInputElement;
    checkbox.click();
    fixture.detectChanges();

    const unequipBtn = el.querySelector('.unequip-card') as HTMLButtonElement;
    unequipBtn.click();
    fixture.detectChanges();

    expect(host.lastUnequipId).toBe(20);
    expect(Array.from(el.querySelectorAll('.unequip-card')).map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('shows a locked look for a restricted equipped card in the unequip list, not raw fabricated data', () => {
    host.equippedDomainCardCount.set(3);
    host.maxEquippedDomainCards.set(3);
    host.equippedDomainCards.set([
      // `name`/`description` already hold the safe placeholder text (see
      // `buildRestrictedCardSummary` in character-sheet-view.mapper.ts) -- domainName/level are
      // genuinely absent, matching what a redacted response sends.
      { id: 20, name: 'Content Not Available', features: [], restricted: true, expansionName: 'Hope & Fear' },
      MOCK_EQUIPPED[1],
    ]);
    fixture.detectChanges();

    const cardButton = el.querySelector('app-daggerheart-card .card') as HTMLElement;
    cardButton.click();
    fixture.detectChanges();

    const checkbox = el.querySelector('.equip-toggle input') as HTMLInputElement;
    checkbox.click();
    fixture.detectChanges();

    const restrictedBtn = el.querySelector('.unequip-card--restricted') as HTMLButtonElement;
    expect(restrictedBtn).toBeTruthy();
    expect(restrictedBtn.querySelector('.unequip-card__lock')).toBeTruthy();
    expect(restrictedBtn.querySelector('.unequip-card__name')?.textContent).toBe('Content Not Available');
    expect(restrictedBtn.querySelector('.unequip-card__domain')).toBeFalsy();
  });

  describe('equipping with a full loadout', () => {
    let step: DomainCardStep;
    const toggles = () => Array.from(el.querySelectorAll<HTMLInputElement>('.equip-toggle input'));

    beforeEach(() => {
      host.maxSelections.set(2);
      host.equippedDomainCardCount.set(3);
      fixture.detectChanges();
      step = fixture.debugElement.children[0].componentInstance as DomainCardStep;
      step.onCardsSelected([MOCK_DOMAIN_CARDS[1], MOCK_DOMAIN_CARDS[2]]);
      fixture.detectChanges();
    });

    it('lets one of two new cards be swapped in and sends the other to the vault', () => {
      toggles()[0].click();
      fixture.detectChanges();

      expect(host.lastEquippedIds).toEqual([11]);
      expect(el.querySelector('.unequip-section')).toBeTruthy();
      expect(toggles()[1].disabled).toBe(true);
      expect(el.querySelector('.equip-section')?.textContent).toContain('0 of 3 slots free');
    });

    it('forgets the swap when the equipped card is no longer picked', () => {
      step.onEquipToggle(11);
      step.onUnequipCard(20);

      step.onCardsSelected([MOCK_DOMAIN_CARDS[2]]);

      expect(host.lastEquippedIds).toEqual([]);
      expect(host.lastUnequipId).toBeUndefined();
    });
  });

  it('should not show unequip section when under max equipped', () => {
    host.equippedDomainCardCount.set(1);
    host.maxEquippedDomainCards.set(3);
    fixture.detectChanges();

    const cardButton = el.querySelector('app-daggerheart-card .card') as HTMLElement;
    cardButton.click();
    fixture.detectChanges();

    const checkbox = el.querySelector('.equip-toggle input') as HTMLInputElement;
    checkbox.click();
    fixture.detectChanges();

    expect(el.querySelector('.unequip-section')).toBeFalsy();
  });

  it('should apply each domain\'s own level cap', () => {
    mockDomainService.getDomainCards.mockReturnValue(of([
      { id: 30, name: 'Original domain', description: '', cardType: 'domain', metadata: { domainId: 1, level: 5 } },
      { id: 31, name: 'Multiclass domain', description: '', cardType: 'domain', metadata: { domainId: 2, level: 4 } },
      { id: 32, name: 'Low multiclass domain', description: '', cardType: 'domain', metadata: { domainId: 2, level: 3 } },
    ]));
    const freshFixture = TestBed.createComponent(TestHost);
    freshFixture.componentInstance.domainAccess.set([{ domainId: 1, maxLevel: 5 }, { domainId: 2, maxLevel: 3 }]);
    freshFixture.detectChanges();

    const step = freshFixture.debugElement.children[0].componentInstance as DomainCardStep;
    expect(step.availableCards().map(c => c.id)).toEqual([30, 32]);
  });

  it('should show the extra-card limit as a note', () => {
    host.capNotice.set('Your extra card can be level 4 at most.');
    fixture.detectChanges();

    const notice = el.querySelector('.cap-notice');
    expect(notice?.textContent).toContain('level 4 at most');
    expect(notice?.getAttribute('role')).toBe('note');
  });

  it('should raise an alert and stay incomplete when the picks break the limit', () => {
    host.capNotice.set('Your extra card can be level 4 at most.');
    host.initialCards.set([]);
    host.picksBreakCap.set(true);
    fixture.detectChanges();
    (el.querySelector('app-daggerheart-card .card') as HTMLElement).click();
    fixture.detectChanges();

    expect(el.querySelector('.cap-notice')?.getAttribute('role')).toBe('alert');
    expect(el.querySelector('.selection-badge')?.classList.contains('complete')).toBe(false);
  });

  it('should render step instruction text', () => {
    const instruction = el.querySelector('.step-instruction');
    expect(instruction?.textContent).toContain('Choose a new domain card');
  });

  it('should show selected tiles when a card is selected', () => {
    const cardButton = el.querySelector('app-daggerheart-card .card') as HTMLElement;
    cardButton.click();
    fixture.detectChanges();

    const tiles = el.querySelectorAll('.selected-tile');
    expect(tiles.length).toBe(1);
    expect(tiles[0].querySelector('.selected-tile__name')?.textContent?.trim()).toBeTruthy();
  });

  it('should not show selected tiles when no cards are selected', () => {
    const tiles = el.querySelectorAll('.selected-tile');
    expect(tiles.length).toBe(0);
  });

  describe('level filter', () => {
    let levelFixture: ComponentFixture<TestHost>;
    let levelEl: HTMLElement;

    beforeEach(async () => {
      mockDomainService.getDomainCards.mockReturnValue(of(MOCK_DOMAIN_CARDS_WITH_LEVELS));

      levelFixture = TestBed.createComponent(TestHost);
      levelFixture.componentInstance.ownedDomainCardIds.set([]);
      levelFixture.detectChanges();
      levelEl = levelFixture.nativeElement as HTMLElement;
    });

    it('should show level filter pills when multiple levels exist', () => {
      const pills = levelEl.querySelectorAll('.level-pill');
      expect(pills.length).toBe(4);
      expect(pills[0].textContent?.trim()).toBe('All');
      expect(pills[1].textContent?.trim()).toBe('1');
      expect(pills[2].textContent?.trim()).toBe('2');
      expect(pills[3].textContent?.trim()).toBe('3');
    });

    it('should filter cards when a level pill is clicked', () => {
      const pills = levelEl.querySelectorAll('.level-pill');
      (pills[1] as HTMLElement).click();
      levelFixture.detectChanges();

      const cards = levelEl.querySelectorAll('app-daggerheart-card');
      expect(cards.length).toBe(2);
    });

    it('should reset filter when All pill is clicked', () => {
      const pills = levelEl.querySelectorAll('.level-pill');
      (pills[1] as HTMLElement).click();
      levelFixture.detectChanges();

      (pills[0] as HTMLElement).click();
      levelFixture.detectChanges();

      const cards = levelEl.querySelectorAll('app-daggerheart-card');
      expect(cards.length).toBe(4);
    });

    it('should not show level filter when only one level exists', () => {
      const singleLevelCards: CardData[] = [
        { id: 11, name: 'Card A', description: 'A', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
        { id: 12, name: 'Card B', description: 'B', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
      ];
      mockDomainService.getDomainCards.mockReturnValue(of(singleLevelCards));

      const singleFixture = TestBed.createComponent(TestHost);
      singleFixture.componentInstance.ownedDomainCardIds.set([]);
      singleFixture.detectChanges();

      const singleEl = singleFixture.nativeElement as HTMLElement;
      expect(singleEl.querySelector('.level-filter')).toBeFalsy();
    });

    it('should mark All pill as active by default', () => {
      const allPill = levelEl.querySelector('.level-pill');
      expect(allPill?.classList.contains('active')).toBe(true);
    });

    it('should mark selected level pill as active', () => {
      const pills = levelEl.querySelectorAll('.level-pill');
      (pills[2] as HTMLElement).click();
      levelFixture.detectChanges();

      expect(pills[2].classList.contains('active')).toBe(true);
      expect(pills[0].classList.contains('active')).toBe(false);
    });

    it('should report the chosen level pill as pressed', () => {
      const pills = Array.from(levelEl.querySelectorAll<HTMLButtonElement>('.level-pill'));
      pills[2].click();
      levelFixture.detectChanges();

      expect(pills.map(p => p.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false']);
    });
  });

  describe('beta layout', () => {
    afterEach(() => {
      localStorage.clear();
      document.documentElement.removeAttribute('data-card-theme');
    });

    function setupBeta(): { fixture: ComponentFixture<TestHost>; host: TestHost; betaEl: HTMLElement } {
      TestBed.inject(PreferencesService).setSheetLayout('beta');
      const betaFixture = TestBed.createComponent(TestHost);
      betaFixture.detectChanges();
      return { fixture: betaFixture, host: betaFixture.componentInstance, betaEl: betaFixture.nativeElement as HTMLElement };
    }

    it('renders an entity selection grid instead of the classic card selection grid', () => {
      const { betaEl } = setupBeta();

      expect(betaEl.querySelector('app-entity-selection-grid')).toBeTruthy();
      expect(betaEl.querySelector('app-card-selection-grid')).toBeNull();
    });

    it('scopes the beta grid to a card surface that is dark by default', () => {
      const { betaEl } = setupBeta();

      const surface = betaEl.querySelector('[data-card-theme]');
      expect(surface?.getAttribute('data-card-theme')).toBe('dark');
      expect(surface?.querySelector('app-entity-selection-grid')).toBeTruthy();
    });

    it('still emits domainCardsSelected when a card is selected in beta', () => {
      const { fixture, host, betaEl } = setupBeta();
      const control = betaEl.querySelector('app-entity-selection-grid [role="radio"]') as HTMLElement;
      control.click();
      fixture.detectChanges();

      expect(host.lastSelectedCards.length).toBe(1);
    });

    describe('tray', () => {
      const names = (root: HTMLElement) => Array.from(root.querySelectorAll('app-new-card-entry .flow-tray__name')).map(n => n.textContent);
      const placeButton = (root: HTMLElement, index: number, place: 'Loadout' | 'Vault') =>
        Array.from(root.querySelectorAll('app-new-card-entry')[index].querySelectorAll<HTMLButtonElement>('.flow-segmented__choice'))
          .find(b => b.textContent === place)!;
      const missing = (f: ComponentFixture<TestHost>) => f.debugElement.children[0].injector.get(FLOW_STEP).missing();

      function setupTray(change: (host: TestHost) => void = () => undefined) {
        TestBed.inject(PreferencesService).setSheetLayout('beta');
        const trayFixture = TestBed.createComponent(TestHost);
        change(trayFixture.componentInstance);
        trayFixture.detectChanges();
        const root = trayFixture.nativeElement as HTMLElement;
        const click = (target: HTMLElement) => { target.click(); trayFixture.detectChanges(); };
        return { fixture: trayFixture, host: trayFixture.componentInstance, root, click };
      }
      const twoNewCards = (host: TestHost) => {
        host.maxSelections.set(2);
        host.equippedDomainCardCount.set(3);
        host.initialCards.set([MOCK_DOMAIN_CARDS[1], MOCK_DOMAIN_CARDS[2]]);
      };

      it('replaces the badge, the tiles and the equip checkboxes', () => {
        const { root } = setupTray(twoNewCards);

        expect(root.querySelector('.selection-badge, .selected-tile, .equip-section')).toBeNull();
        expect(names(root)).toEqual(['Ice Shield', 'Shadow Step']);
      });

      it('sends a new card to the vault unless the player chooses the loadout', () => {
        const { host, root, click } = setupTray(h => h.initialCards.set([MOCK_DOMAIN_CARDS[1]]));
        expect(placeButton(root, 0, 'Vault').getAttribute('aria-pressed')).toBe('true');

        click(placeButton(root, 0, 'Loadout'));
        expect(host.lastEquippedIds).toEqual([11]);

        click(placeButton(root, 0, 'Vault'));
        expect(host.lastEquippedIds).toEqual([]);
      });

      it('asks which card to move out when the loadout is full', () => {
        const { fixture, host, root, click } = setupTray(twoNewCards);
        expect(root.querySelector('app-owned-card-options')).toBeNull();

        click(placeButton(root, 0, 'Loadout'));
        expect(missing(fixture)).toBe('Choose a card to move to your vault to continue.');

        click(root.querySelectorAll<HTMLInputElement>('app-owned-card-options input')[1]);
        expect(host.lastUnequipId).toBe(21);
        expect(missing(fixture)).toBeNull();
      });

      it('refuses the loadout to a card with no room, and says why', () => {
        const { host, root, click } = setupTray(twoNewCards);
        click(placeButton(root, 0, 'Loadout'));

        const blocked = placeButton(root, 1, 'Loadout');
        click(blocked);

        expect(host.lastEquippedIds).toEqual([11]);
        expect(blocked.disabled).toBe(false);
        expect(blocked.getAttribute('aria-disabled')).toBe('true');
        expect(root.querySelector(`#${blocked.getAttribute('aria-describedby')}`)?.textContent)
          .toContain('Only one card can leave your loadout');
      });

      it('removes a card, its place in the loadout and the swap made for it', () => {
        const { host, root, click } = setupTray(h => {
          twoNewCards(h);
          h.initialEquippedIds.set([11]);
          h.initialUnequipId.set(20);
        });

        click(root.querySelector<HTMLButtonElement>('button[aria-label="Remove Ice Shield"]')!);

        expect(host.lastSelectedCards.map(c => c.id)).toEqual([12]);
        expect(host.lastEquippedIds).toEqual([]);
        expect(host.lastUnequipId).toBeUndefined();
      });

      it.each<[string, (host: TestHost) => void, string | null]>([
        ['no card', () => undefined, 'Choose a domain card to continue.'],
        ['none of several', h => h.maxSelections.set(2), 'Choose 2 domain cards to continue.'],
        ['one of two', h => { h.maxSelections.set(2); h.initialCards.set([MOCK_DOMAIN_CARDS[1]]); }, 'Choose one more domain card to continue.'],
        ['picks over the limit', h => { twoNewCards(h); h.picksBreakCap.set(true); }, 'Swap one of your new cards for a lower-level one to continue.'],
        ['every card', h => h.initialCards.set([MOCK_DOMAIN_CARDS[1]]), null],
      ])('says what is missing with %s', (_, change, expected) => {
        expect(missing(setupTray(change).fixture)).toBe(expected);
      });
    });

    it('leaves classic rendering untouched when sheetLayout is classic', () => {
      expect(el.querySelector('app-entity-selection-grid')).toBeNull();
      expect(el.querySelector('app-card-selection-grid')).toBeTruthy();
    });

    it('caps the beta grid at 2 columns', () => {
      const { fixture } = setupBeta();
      const grid = fixture.debugElement.query(By.directive(EntitySelectionGrid));

      expect((grid.componentInstance as EntitySelectionGrid).columns()).toBe(2);
    });

    it('does not set layout="wide" on the beta grid (columns would lose to it)', () => {
      const { fixture } = setupBeta();
      const grid = fixture.debugElement.query(By.directive(EntitySelectionGrid));

      expect((grid.componentInstance as EntitySelectionGrid).layout()).toBe('default');
    });

    it('keeps the classic grid at layout="wide"', () => {
      const grid = fixture.debugElement.query(By.directive(CardSelectionGrid));

      expect((grid.componentInstance as CardSelectionGrid).layout()).toBe('wide');
    });
  });
});
