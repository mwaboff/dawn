import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { CharacterSheetBeta } from './character-sheet-beta';
import { CharacterSheetService } from '../../core/services/character-sheet.service';
import { AuthService } from '../../core/services/auth.service';
import { DiceRollerService } from '../../core/services/dice-roller.service';
import { TransformationCardService } from '../../shared/services/transformation-card.service';
import { CompanionService } from '../../shared/services/companion.service';
import { RestOutcome } from './components/rest/models/rest.model';
import { CharacterSheetResponse } from '../create-character/models/character-sheet-api.model';
import { InventorySection } from '../character-sheet/components/inventory-section/inventory-section';
import { InventorySectionBeta } from './components/inventory-section-beta/inventory-section-beta';
import { BeastformSection } from '../character-sheet/components/beastform-section/beastform-section';
import { MartialStancePanel } from '../character-sheet/components/martial-stance-panel/martial-stance-panel';
import { TransformationPanel } from '../character-sheet/components/transformation-panel/transformation-panel';
import { CompanionPanel } from '../character-sheet/components/companion-panel/companion-panel';
import { BeastformSectionBeta } from './components/beastform-section-beta/beastform-section-beta';
import { MartialStancePanelBeta } from './components/martial-stance-panel-beta/martial-stance-panel-beta';
import { TransformationPanelBeta } from './components/transformation-panel-beta/transformation-panel-beta';
import { CompanionPanelBeta } from './components/companion-panel-beta/companion-panel-beta';

/**
 * `CharacterSheetBeta` inherits every save pipeline, equip constraint and handler from
 * `CharacterSheet` unchanged (only the template/CSS are new) -- `character-sheet.spec.ts` already
 * covers that logic exhaustively, so per .agents/rules/testing.md this file does not re-test it.
 * It covers only what's actually new: the four collapsible card groups render through `EntityCard`
 * in the right order, the four Hope & Fear panels are the *beta* siblings (not the classic ones a
 * copy/paste typo could silently reintroduce), and equipment/inventory still render through the
 * reused classic pieces. `CollapsibleCardGroup`'s own disclosure mechanics are its spec's job --
 * what's tested here is which groups exist, what lands in them, and which one starts collapsed.
 */
const mockResponse: CharacterSheetResponse = {
  id: 1,
  name: 'Aragorn',
  level: 5,
  evasion: 10,
  armorMax: 5,
  armorMarked: 0,
  majorDamageThreshold: 3,
  severeDamageThreshold: 6,
  agilityModifier: 0,
  agilityMarked: false,
  strengthModifier: 0,
  strengthMarked: false,
  finesseModifier: 0,
  finesseMarked: false,
  instinctModifier: 0,
  instinctMarked: false,
  presenceModifier: 0,
  presenceMarked: false,
  knowledgeModifier: 0,
  knowledgeMarked: false,
  hitPointMax: 10,
  hitPointMarked: 0,
  stressMax: 6,
  stressMarked: 0,
  hopeMax: 3,
  hopeMarked: 0,
  gold: 50,
  ownerId: 1,
  notes: '',
  proficiency: 1,
  transformationEnabled: true,
  companionsEnabled: true,
  equippedDomainCardIds: [101],
  vaultDomainCardIds: [102],
  communityCardIds: [],
  ancestryCardIds: [],
  subclassCardIds: [],
  domainCardIds: [101, 102],
  // One `classes` entry now serves both the class card and `showBeastforms()`, which reads the
  // same field -- the fixture used to carry a duplicate `classCards` copy for the card.
  classes: [{
    id: 1,
    name: 'Sorcerer',
    description: 'Arcane bloodline.',
    classFeatures: [{ id: 1, name: 'Beastform', description: 'Transform.' }],
  }],
  subclassCards: [{ id: 2, name: 'Warden of the Elements', level: 'Mastery', domainNames: ['Sage', 'Valor'], features: [{ id: 1, name: 'Stance Fighter', description: 'Choose a stance.' }] }],
  ancestryCards: [{ id: 3, name: 'Elf', description: 'Keen senses.', features: [] }],
  communityCards: [{ id: 4, name: 'Highborne', description: 'Raised in privilege.', features: [] }],
  domainCards: [
    { id: 101, name: 'Rock Barrage', description: 'Hurl stone.', associatedDomain: { id: 9, name: 'Valor' }, level: 3, recallCost: 2, features: [] },
    { id: 102, name: 'Rune Ward', description: 'A shimmering ward.', associatedDomain: { id: 7, name: 'Sage' }, level: 1, features: [] },
  ],
  inventoryWeapons: [],
  inventoryArmors: [],
  inventoryItems: [],
  experienceIds: [],
  createdAt: '2026-01-01T00:00:00',
  lastModifiedAt: '2026-01-01T00:00:00',
};

describe('CharacterSheetBeta', () => {
  let fixture: ComponentFixture<CharacterSheetBeta>;
  let component: CharacterSheetBeta;

  /** Configures a fresh TestBed module. Does not create or flush the component, so callers that
   * need to inspect pre-ngOnInit state can create it themselves before the first detectChanges. */
  function configure(
    routeId: string,
    serviceResponse = of(mockResponse),
    authUser: object | null = { id: 1 },
    companions: object[] = [],
  ) {
    TestBed.configureTestingModule({
      imports: [CharacterSheetBeta],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CharacterSheetService, useValue: { getCharacterSheet: vi.fn().mockReturnValue(serviceResponse), updateCharacterSheet: vi.fn().mockReturnValue(of(mockResponse)) } },
        { provide: AuthService, useValue: { user: vi.fn().mockReturnValue(authUser), isAdmin: vi.fn().mockReturnValue(false), isLoggedIn: vi.fn().mockReturnValue(true) } },
        { provide: TransformationCardService, useValue: { getAllTransformationCards: vi.fn().mockReturnValue(of([])) } },
        { provide: CompanionService, useValue: { getCompanions: vi.fn().mockReturnValue(of(companions)), updateCompanion: vi.fn().mockReturnValue(of({})) } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => routeId } } } },
      ],
    });
  }

  function createComponent(serviceResponse = of(mockResponse)) {
    configure('1', serviceResponse);
    fixture = TestBed.createComponent(CharacterSheetBeta);
    component = fixture.componentInstance;
    TestBed.inject(DiceRollerService);
    fixture.detectChanges();
  }

  it('creates the component', () => {
    createComponent();
    expect(component).toBeTruthy();
  });

  it('leads the owner to the Journal of the campaign, from beside "Rest"', () => {
    createComponent(of({ ...mockResponse, campaignId: 7 }));
    TestBed.inject(HttpTestingController).expectOne(request => request.url.endsWith('/campaigns/7/journal/status'))
      .flush({ role: 'PLAYER', revision: 'r1', hasNews: false });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.sheet-header a[href="/campaign/7/journal"]')).toBeTruthy();
  });

  it('inherits ngOnInit and renders the loaded sheet name and level', () => {
    createComponent();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Aragorn');
    expect(text).toContain('5');
  });

  it('asks for card actions and domains on top of what the classic sheet asks for', () => {
    createComponent();

    const { getCharacterSheet } = TestBed.inject(CharacterSheetService);
    expect(getCharacterSheet).toHaveBeenCalledWith(1, expect.arrayContaining(['domainCards', 'features', 'actions', 'associatedDomain']));
  });

  it('starts in loading state before the first detectChanges runs ngOnInit', () => {
    configure('1');
    const freshFixture = TestBed.createComponent(CharacterSheetBeta);
    expect(freshFixture.componentInstance.loading()).toBe(true);
  });

  it('renders an error state when the id is invalid, inherited from CharacterSheet.ngOnInit', () => {
    configure('not-a-number', of(mockResponse), null);
    const badFixture = TestBed.createComponent(CharacterSheetBeta);
    badFixture.detectChanges();
    expect(badFixture.nativeElement.querySelector('.sheet-error')).toBeTruthy();
  });

  function entityCards(root: HTMLElement = fixture.nativeElement): HTMLElement[] {
    return Array.from(root.querySelectorAll('app-entity-card'));
  }

  /** The `<app-collapsible-card-group>` whose header reads `heading`, or undefined if that group
   * isn't on the page (an empty group renders nothing at all). */
  function cardGroup(heading: string): HTMLElement | undefined {
    const root = fixture.nativeElement as HTMLElement;
    return Array.from(root.querySelectorAll<HTMLElement>('app-collapsible-card-group')).find(
      group => group.querySelector('.card-group__label')?.textContent?.trim() === heading,
    );
  }

  function cardNamesIn(heading: string): string[] {
    const group = cardGroup(heading);
    return Array.from(group?.querySelectorAll<HTMLElement>('.entity-card__name') ?? []).map(
      el => el.textContent?.trim() ?? '',
    );
  }

  /** Clicks a group's header toggle -- the Domain Card Vault needs this before its cards exist. */
  function toggleGroup(heading: string): void {
    (cardGroup(heading)?.querySelector('.card-group__toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  it('renders one EntityCard per class/subclass/ancestry/community and equipped domain card', () => {
    createComponent();
    // The vault group starts collapsed, so its one card is deliberately absent from this count.
    expect(entityCards().length).toBe(1 + 1 + 1 + 1 + 1);
  });

  it('maps a subclass card\'s level onto the EntityCard subtitle text', () => {
    createComponent();
    const names = entityCards().map(el => el.textContent);
    expect(names.some(t => t?.includes('Warden of the Elements') && t.includes('Mastery'))).toBe(true);
  });

  describe('combined Class & Subclass group', () => {
    const multiclassResponse: CharacterSheetResponse = {
      ...mockResponse,
      classes: [
        { id: 1, name: 'Sorcerer', classFeatures: [] },
        { id: 7, name: 'Warrior', classFeatures: [] },
      ],
      subclassCards: [
        { id: 20, name: 'Call of the Brave', associatedClassId: 7, level: 'FOUNDATION', features: [] },
        { id: 12, name: 'Elemental Fury', associatedClassId: 1, level: 'MASTERY', features: [] },
        { id: 10, name: 'Elemental Origin', associatedClassId: 1, level: 'FOUNDATION', features: [] },
      ],
    };

    it('renders class and subclass cards under one heading instead of two groups', () => {
      createComponent();

      expect(cardGroup('Class & Subclass')).toBeTruthy();
      expect(cardGroup('Class')).toBeUndefined();
      expect(cardGroup('Subclass')).toBeUndefined();
      expect(cardNamesIn('Class & Subclass')).toEqual(['Sorcerer', 'Warden of the Elements']);
    });

    it('lists every class in API order, then each class\'s subclasses lowest level first', () => {
      createComponent(of(multiclassResponse));

      expect(cardNamesIn('Class & Subclass')).toEqual([
        'Sorcerer',
        'Warrior',
        'Elemental Origin',
        'Elemental Fury',
        'Call of the Brave',
      ]);
    });

    it('renders a class card and a subclass card that share a numeric id without a track collision', () => {
      expect(() =>
        createComponent(
          of({
            ...mockResponse,
            classes: [{ id: 3, name: 'Sorcerer', classFeatures: [] }],
            subclassCards: [{ id: 3, name: 'Elemental Origin', associatedClassId: 3, level: 'FOUNDATION', features: [] }],
          }),
        ),
      ).not.toThrow();
      expect(cardNamesIn('Class & Subclass')).toEqual(['Sorcerer', 'Elemental Origin']);
    });
  });

  it.each([
    ['ADD', 2, '+2 Evasion'],
    ['ADD', -1, '-1 Evasion'],
    ['MULTIPLY', 2, '×2 Evasion'],
    ['SET', 12, 'Evasion 12'],
  ])('prints a feature\'s %s %i modifier once', (operation, value, printed) => {
    createComponent(of({
      ...mockResponse,
      ancestryCards: [{
        id: 3,
        name: 'Elf',
        features: [{ name: 'Nimble', description: 'Quick.', modifiers: [{ target: 'EVASION', operation, value }] }],
      }],
    }));

    const tags = cardGroup('Ancestry & Community')!.querySelectorAll('.entity-card__feature-tags .entity-card__tag');
    expect(Array.from(tags).map(tag => tag.textContent?.trim())).toEqual([printed]);
  });

  describe('combined Ancestry & Community group', () => {
    it('renders ancestry cards before community cards under one heading', () => {
      createComponent();

      expect(cardGroup('Ancestry & Community')).toBeTruthy();
      expect(cardNamesIn('Ancestry & Community')).toEqual(['Elf', 'Highborne']);
    });

    it('keeps the group when only one of the two card types is present', () => {
      createComponent(of({ ...mockResponse, ancestryCards: [], ancestryCardIds: [] }));

      expect(cardNamesIn('Ancestry & Community')).toEqual(['Highborne']);
    });
  });

  it('collapses a group and hides its cards when its heading is clicked', () => {
    createComponent();

    toggleGroup('Class & Subclass');

    expect(cardNamesIn('Class & Subclass')).toEqual([]);
    expect(cardGroup('Class & Subclass')?.querySelector('.card-group__label')?.textContent?.trim())
      .toBe('Class & Subclass');
  });

  it('shows the equipped/max count on the Equipped Domain Cards heading', () => {
    createComponent();
    const count = cardGroup('Equipped Domain Cards')?.querySelector('.card-group__count');
    expect(count?.textContent?.trim()).toBe('1/5');
  });

  it('moves a domain card from equipped to vault when its inherited Vault handler fires', () => {
    createComponent();
    const vaultBtn = fixture.nativeElement.querySelector('.card-swap-btn--vault') as HTMLButtonElement;
    expect(vaultBtn).toBeTruthy();

    vaultBtn.click();
    fixture.detectChanges();

    expect(component.equippedDomainCardEntries().length).toBe(0);
    expect(component.vaultDomainCardEntries().length).toBe(2);
  });

  it('starts the Domain Card Vault collapsed, with its count still visible', () => {
    createComponent();

    expect(entityCards(cardGroup('Domain Card Vault')!).length).toBe(0);
    expect(cardGroup('Domain Card Vault')?.querySelector('.card-group__count')?.textContent?.trim()).toBe('1');
  });

  it('renders vault domain cards as muted EntityCards once the vault is expanded', () => {
    createComponent();
    toggleGroup('Domain Card Vault');

    const vaulted = fixture.debugElement.query(By.css('.vault-section app-entity-card'));
    expect(vaulted.nativeElement.classList.contains('entity-card--muted')).toBe(true);
  });

  it('moves a domain card from vault to equipped when its inherited Equip handler fires', () => {
    createComponent();
    toggleGroup('Domain Card Vault');

    const equipBtn = fixture.nativeElement.querySelector('.card-swap-btn--equip') as HTMLButtonElement;
    expect(equipBtn).toBeTruthy();

    equipBtn.click();
    fixture.detectChanges();

    expect(component.equippedDomainCardEntries().length).toBe(2);
    expect(component.vaultDomainCardEntries().length).toBe(0);
  });

  describe('restricted domain cards (SRD vs. paid-expansion content gating)', () => {
    const restrictedResponse: CharacterSheetResponse = {
      ...mockResponse,
      domainCards: mockResponse.domainCards!.map(card => ({
        ...card,
        restricted: true,
        expansionName: 'Hope & Fear',
      })),
    };

    it('offers no Equip action on a restricted vaulted card -- activating rules the player cannot see', () => {
      createComponent(of(restrictedResponse));
      toggleGroup('Domain Card Vault');

      const vaultSection = fixture.nativeElement.querySelector('.vault-section');
      expect(vaultSection.querySelector('app-entity-card')).toBeTruthy();
      expect(vaultSection.querySelector('.card-swap-btn--equip')).toBeFalsy();
    });

    it('still offers the Vault action on a restricted equipped card -- the removal exception', () => {
      createComponent(of(restrictedResponse));

      const vaultBtn = fixture.nativeElement.querySelector('.cards-section .card-swap-btn--vault') as HTMLButtonElement;
      expect(vaultBtn).toBeTruthy();
      expect(vaultBtn.textContent).toContain('Vault');
    });
  });

  describe('header stats for a restricted equipped armor (SRD vs. paid-expansion content gating)', () => {
    // Same fix as classic (`armorRestricted`/`lockedStatLabel`, inherited from `CharacterSheet`) --
    // Armor score/Major/Severe Damage Threshold must never show the mapper's internal 0 fallback
    // as the literal number once the equipped armor is restricted.
    const restrictedArmorResponse: CharacterSheetResponse = {
      ...mockResponse,
      inventoryArmors: [{
        id: 200, armorId: 20, equipped: true,
        armor: { id: 20, name: 'ignored', restricted: true, expansionName: 'Hope & Fear' },
      }],
    };

    function shieldFor(label: string): HTMLElement {
      const el = fixture.nativeElement as HTMLElement;
      const shields = Array.from(el.querySelectorAll<HTMLElement>('.shield'));
      return shields.find(s => s.querySelector('.shield__label')?.textContent?.trim() === label)!;
    }

    it('shows a lock icon in the Armor shield instead of a fabricated 0', () => {
      createComponent(of(restrictedArmorResponse));

      const armorShield = shieldFor('Armor');
      expect(armorShield.querySelector('.shield__value--locked app-lock-icon')).toBeTruthy();
      expect(armorShield.querySelector('.shield__value:not(.shield__value--locked)')).toBeFalsy();
    });

    it('shows a lock icon for Major and Severe Damage Threshold instead of level-only numbers presented as fact', () => {
      createComponent(of(restrictedArmorResponse));

      const markers = fixture.nativeElement.querySelectorAll('.damage-marker__value--locked app-lock-icon');
      expect(markers.length).toBe(2);
      expect(fixture.nativeElement.querySelector('.damage-marker__value:not(.damage-marker__value--locked)')).toBeFalsy();
    });

    it('shows real numbers, not lock icons, once the equipped armor is unrestricted', () => {
      createComponent(of({
        ...mockResponse,
        inventoryArmors: [{ id: 200, armorId: 20, equipped: true, armor: { id: 20, name: 'Chainmail', baseScore: 4, features: [] } }],
      }));

      expect(shieldFor('Armor').querySelector('.shield__value--locked')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.damage-marker__value--locked')).toBeFalsy();
    });

    it('sets armorInsteadUnavailableReason (for the companion "mark Armor instead" offer) when armor is restricted -- inherited from CharacterSheet', () => {
      createComponent(of(restrictedArmorResponse));

      expect(component.armorInsteadUnavailableReason()).toContain('Mark Armor Instead unavailable');
      expect(component.armorInsteadUnavailableReason()).toContain('Hope & Fear');
    });

    it('leaves armorInsteadUnavailableReason null once armor is unrestricted', () => {
      createComponent(of({
        ...mockResponse,
        inventoryArmors: [{ id: 200, armorId: 20, equipped: true, armor: { id: 20, name: 'Chainmail', baseScore: 4, features: [] } }],
      }));

      expect(component.armorInsteadUnavailableReason()).toBeNull();
    });
  });

  it('renders the beta beastform section, not the classic one', () => {
    createComponent();
    expect(fixture.debugElement.query(By.directive(BeastformSectionBeta))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(BeastformSection))).toBeNull();
  });

  it('renders the beta martial stance panel, not the classic one', () => {
    createComponent();
    expect(fixture.debugElement.query(By.directive(MartialStancePanelBeta))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(MartialStancePanel))).toBeNull();
  });

  it('renders the beta transformation panel, not the classic one', () => {
    createComponent();
    expect(fixture.debugElement.query(By.directive(TransformationPanelBeta))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(TransformationPanel))).toBeNull();
  });

  it('renders the beta companion panel, not the classic one', () => {
    createComponent();
    expect(fixture.debugElement.query(By.directive(CompanionPanelBeta))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(CompanionPanel))).toBeNull();
  });

  it('renders the beta inventory section, not the classic one', () => {
    createComponent();
    expect(fixture.debugElement.query(By.directive(InventorySectionBeta))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(InventorySection))).toBeNull();
  });

  it('shows the empty state when no weapon is equipped (Equipped Armor stays fully deferred)', () => {
    createComponent();
    expect(fixture.nativeElement.querySelector('.column-right .empty-state')?.textContent).toContain('No weapons equipped');
  });

  it('renders a weapon whose features both have blank names without throwing on duplicate @for track keys', () => {
    // character-sheet-view.mapper.ts:178 defaults an absent feature name to '' -- two nameless
    // features on the same weapon used to collide under `track feature.name` and crash the @for.
    const blankNamedFeatures = [{ description: 'First unnamed feature.' }, { description: 'Second unnamed feature.' }];
    expect(() =>
      createComponent(
        of({
          ...mockResponse,
          inventoryWeapons: [
            {
              id: 1,
              weaponId: 1,
              equipped: true,
              slot: 'PRIMARY',
              weapon: { id: 1, name: 'Nameless Blade', features: blankNamedFeatures },
            },
          ],
        }),
      ),
    ).not.toThrow();
    expect(fixture.nativeElement.textContent).toContain('First unnamed feature.');
    expect(fixture.nativeElement.textContent).toContain('Second unnamed feature.');
  });

  it('does not render a card group when both of its card arrays are empty', () => {
    createComponent(
      of({ ...mockResponse, ancestryCards: [], ancestryCardIds: [], communityCards: [], communityCardIds: [] }),
    );

    expect(cardGroup('Ancestry & Community')).toBeUndefined();
  });

  describe('in-place item dialog', () => {
    it('opens the item dialog with the kind and itemId instead of navigating when editing an inventory item', () => {
      createComponent();
      const navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigate');

      component.onEditInventoryItem({ type: 'weapon', itemId: 42 });

      expect(component.itemModalRequest()).toEqual({ kind: 'weapon', itemId: 42 });
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('opens the dialog in create mode with a null itemId', () => {
      createComponent();

      component.setCreatingItemKind('weapon');

      expect(component.itemModalRequest()).toEqual({ kind: 'weapon', itemId: null });
    });

    it('closes the dialog when setCreatingItemKind(null) is called', () => {
      createComponent();
      component.setCreatingItemKind('weapon');

      component.setCreatingItemKind(null);

      expect(component.itemModalRequest()).toBeNull();
    });

    it('closes the dialog and re-requests the sheet when the item dialog reports an update', () => {
      createComponent();
      component.itemModalRequest.set({ kind: 'weapon', itemId: 42 });
      const service = TestBed.inject(CharacterSheetService) as unknown as { getCharacterSheet: ReturnType<typeof vi.fn> };
      service.getCharacterSheet.mockClear();

      component.onItemModalUpdated();

      expect(component.itemModalRequest()).toBeNull();
      expect(service.getCharacterSheet).toHaveBeenCalledWith(1, expect.any(Array));
    });
  });

  describe('click-to-roll', () => {
    function traitButton(name: string): HTMLButtonElement {
      const root = fixture.nativeElement as HTMLElement;
      const badge = Array.from(root.querySelectorAll<HTMLElement>('.trait-badge'))
        .find(el => el.textContent?.includes(name));
      return badge!.querySelector('.trait-badge__roll') as HTMLButtonElement;
    }

    it('rolls a trait with its modifier and no advantage state on a plain click', () => {
      createComponent(of({ ...mockResponse, agilityModifier: 2 }));
      const service = TestBed.inject(DiceRollerService);
      const spy = vi.spyOn(service, 'externalTrigger');

      traitButton('Agility').click();

      expect(spy).toHaveBeenCalledWith({
        dice: [],
        includeDuality: true,
        modifiers: [{ label: 'Agility', value: 2 }],
        advantage: undefined,
        autoRoll: true,
        label: 'Agility Roll',
      });
    });

    // On a phone there are three tiles to a row. That a tile's diamond isn't covered by its roll
    // button can only be checked in a browser, because jsdom has no layout.
    it('opens the box of a changed trait away from the sides of the screen', () => {
      const modifiers = ['AGILITY', 'STRENGTH', 'FINESSE', 'INSTINCT', 'PRESENCE', 'KNOWLEDGE']
        .map(target => ({ target, operation: 'ADD', value: 1 }));
      const armor = { id: 20, name: 'Chainmail', features: [{ name: 'Light', description: 'Light.', modifiers }] };
      createComponent(of({ ...mockResponse, inventoryArmors: [{ id: 200, armorId: 20, equipped: true, armor }] } as unknown as CharacterSheetResponse));

      const boxes = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.trait-badge .mod-indicator__tooltip'));
      const sides = boxes.map(({ classList }) =>
        ['start', 'end'].find(side => classList.contains(`mod-indicator__tooltip--${side}`)) ?? 'center');

      expect(sides).toEqual(['start', 'center', 'end', 'start', 'center', 'end']);
    });

    it('is a native <button>, so Enter/Space (which the browser turns into a click) activates it -- no bespoke keyboard handler needed', () => {
      createComponent();
      expect(traitButton('Agility').tagName).toBe('BUTTON');
    });

    const advantageCases: { option: 'advantage' | 'normal' | 'disadvantage'; expected: 'advantage' | 'disadvantage' | undefined }[] = [
      { option: 'advantage', expected: 'advantage' },
      { option: 'normal', expected: undefined },
      { option: 'disadvantage', expected: 'disadvantage' },
    ];

    for (const { option, expected } of advantageCases) {
      it(`rolls with advantage state '${expected}' when the A/N/D menu emits '${option}'`, () => {
        createComponent();
        const service = TestBed.inject(DiceRollerService);
        const spy = vi.spyOn(service, 'externalTrigger');

        component.onRollTrait(component.characterSheet()!.traits[0], option);

        expect(spy).toHaveBeenCalledWith(expect.objectContaining({ advantage: expected }));
      });
    }

    const weaponWithDamage = {
      id: 1,
      weaponId: 1,
      equipped: true,
      slot: 'PRIMARY' as const,
      weapon: {
        id: 1,
        name: 'Longsword',
        damage: { diceCount: null, diceType: 'd8', modifier: 3, damageType: 'PHYSICAL', notation: '' },
        features: [],
      },
    };

    it('gives the equipped weapon’s rolls the character’s Proficiency', () => {
      createComponent(of({ ...mockResponse, proficiency: 3, inventoryWeapons: [weaponWithDamage] }));
      const spy = vi.spyOn(TestBed.inject(DiceRollerService), 'externalTrigger');

      (fixture.nativeElement.querySelector('app-weapon-rolls button') as HTMLButtonElement).click();

      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ dice: [{ type: 'd8', count: 3 }], label: 'Longsword Damage' }));
    });
  });

  /**
   * The rest flow itself is covered by the `rest/` specs. What is beta's job -- and only beta's --
   * is that the control is mounted where it belongs, gated on ownership, and that submitting
   * produces exactly one PUT with a clean rollback.
   */
  describe('rest', () => {
    /** A rest whose only effect is clearing the two marked Hit Points the fixture starts with. */
    const OUTCOME: RestOutcome = {
      restType: 'long',
      nextState: {} as RestOutcome['nextState'],
      changes: {
        hitPointMarked: 0,
        stressMarked: 0,
        armorMarked: 0,
        hopeHeld: 2,
        focusHeld: 0,
        favor: 0,
        wolfFormActive: false,
      },
      previous: {
        hitPointMarked: 2,
        stressMarked: 0,
        armorMarked: 0,
        hopeHeld: 2,
        focusHeld: 0,
        favor: 0,
        wolfFormActive: false,
      },
      companionChanges: [],
      cardUpdate: {},
      summary: [],
      stillActive: [],
      unchanged: false,
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    function sheetService() {
      return TestBed.inject(CharacterSheetService) as unknown as {
        getCharacterSheet: ReturnType<typeof vi.fn>;
        updateCharacterSheet: ReturnType<typeof vi.fn>;
      };
    }

    it('mounts the rest control in the header, below the shields', () => {
      createComponent();

      const aside = fixture.nativeElement.querySelector('.sheet-header__aside');
      expect(aside.querySelector('.sheet-header__stats + .sheet-header__breaks app-rest-control')).not.toBeNull();
    });

    it('hides the rest control from someone else’s sheet', () => {
      configure('1', of(mockResponse), { id: 999 });
      fixture = TestBed.createComponent(CharacterSheetBeta);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-rest-control')).toBeNull();
    });

    it('sends exactly one update for a submitted rest', () => {
      createComponent();

      component.onRestSubmitted(OUTCOME);

      expect(sheetService().updateCharacterSheet).toHaveBeenCalledTimes(1);
    });

    /**
     * Only what the rest moved: a body that also restated `wolfFormActive` would be rejected
     * outright for a character whose GM has not enabled transformations.
     */
    it('sends only the fields the rest moved as the update body', () => {
      createComponent();

      component.onRestSubmitted(OUTCOME);

      expect(sheetService().updateCharacterSheet).toHaveBeenCalledWith(1, { hitPointMarked: 0 });
    });

    it('reports the save so the modal can show its summary', () => {
      createComponent();

      component.onRestSubmitted(OUTCOME);

      expect(component.restApply()).toEqual({ status: 'saved' });
    });

    it('sends nothing for a rest that moved nothing', () => {
      createComponent();

      component.onRestSubmitted({ ...OUTCOME, unchanged: true });

      expect(sheetService().updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('still reaches the summary for a rest that moved nothing', () => {
      createComponent();

      component.onRestSubmitted({ ...OUTCOME, unchanged: true });

      expect(component.restApply()).toEqual({ status: 'saved' });
    });

    describe('companion writes', () => {
      /** Full enough to render: the companion panel mounts a real card, which needs the attack. */
      const COMPANION = {
        id: 7,
        characterSheetId: 1,
        name: 'Rex',
        evasion: 10,
        baseEvasion: 10,
        attackName: 'Bite',
        attackRange: 'MELEE',
        baseAttackRange: 'MELEE',
        damageDice: 'D6',
        baseDamageDice: 'D6',
        attackDiceCount: 1,
        damageType: 'PHYSICAL',
        stressMarked: 3,
        stressMax: 4,
        baseStressMax: 4,
        outOfScene: false,
        origin: 'MANUAL',
        advancesOnLevelUp: true,
        trainings: [],
        remainingByOption: {},
        createdAt: '2026-01-01T00:00:00',
        lastModifiedAt: '2026-01-01T00:00:00',
      };

      function companionService() {
        return TestBed.inject(CompanionService) as unknown as {
          updateCompanion: ReturnType<typeof vi.fn>;
        };
      }

      function createWithCompanion() {
        configure('1', of(mockResponse), { id: 1 }, [COMPANION]);
        fixture = TestBed.createComponent(CharacterSheetBeta);
        component = fixture.componentInstance;
        fixture.detectChanges();
      }

      it('offers the rest the sheet’s companions', () => {
        createWithCompanion();

        expect(component.restState()?.companions).toEqual([
          { id: 7, name: 'Rex', stressMarked: 3, stressMax: 4, hasCreatureComfort: false },
        ]);
      });

      it('sends one companion update per companion the rest moved', () => {
        createWithCompanion();

        component.onRestSubmitted({
          ...OUTCOME,
          companionChanges: [{ id: 7, stressMarked: 1 }],
        });

        expect(companionService().updateCompanion).toHaveBeenCalledWith(7, { stressMarked: 1 });
      });

      it('sends no companion update when the rest moved none', () => {
        createWithCompanion();

        component.onRestSubmitted(OUTCOME);

        expect(companionService().updateCompanion).not.toHaveBeenCalled();
      });

      /** A rest whose only effect was on a companion still has to reach its summary. */
      it('reaches the summary without a sheet update when only a companion moved', () => {
        createWithCompanion();

        component.onRestSubmitted({
          ...OUTCOME,
          changes: OUTCOME.previous,
          companionChanges: [{ id: 7, stressMarked: 1 }],
        });

        expect(sheetService().updateCharacterSheet).not.toHaveBeenCalled();
        expect(component.restApply()).toEqual({ status: 'saved' });
      });

      /**
       * A failed sheet save leaves the modal on the moves step with its selections and Creature
       * Comfort elections intact, and a resubmit re-resolves against the LIVE companion state --
       * so a companion cleared before the failure would be cleared twice, spending one
       * once-per-rest Creature Comfort on two clears. Nothing may be written until the sheet is.
       */
      it('writes no companion when the sheet save fails, so a retry cannot double-clear', () => {
        configure('1', of(mockResponse), { id: 1 }, [COMPANION]);
        TestBed.overrideProvider(CharacterSheetService, {
          useValue: {
            getCharacterSheet: vi.fn().mockReturnValue(of(mockResponse)),
            updateCharacterSheet: vi.fn().mockReturnValue(throwError(() => new Error('boom'))),
          },
        });
        fixture = TestBed.createComponent(CharacterSheetBeta);
        component = fixture.componentInstance;
        fixture.detectChanges();

        component.onRestSubmitted({
          ...OUTCOME,
          companionChanges: [{ id: 7, stressMarked: 1 }],
        });

        expect(companionService().updateCompanion).not.toHaveBeenCalled();
        expect(component.companions()[0].stressMarked).toBe(3);
        expect(component.restApply()).toEqual({ status: 'error' });
      });

      it('reports a failed companion write so the summary cannot claim it saved', () => {
        configure('1', of(mockResponse), { id: 1 }, [COMPANION]);
        TestBed.overrideProvider(CompanionService, {
          useValue: {
            getCompanions: vi.fn().mockReturnValue(of([COMPANION])),
            updateCompanion: vi.fn().mockReturnValue(throwError(() => new Error('boom'))),
          },
        });
        fixture = TestBed.createComponent(CharacterSheetBeta);
        component = fixture.componentInstance;
        fixture.detectChanges();

        component.onRestSubmitted({
          ...OUTCOME,
          companionChanges: [{ id: 7, stressMarked: 1 }],
        });

        expect(component.restCompanionSaveFailed()).toBe(true);
      });

      /** The banner is scoped to this rest, not inherited from an earlier companion edit. */
      it('does not report a stale companion error against a fresh rest', () => {
        createWithCompanion();
        component.companionError.set('Failed to update Stress.');

        component.onRestSubmitted(OUTCOME);

        expect(component.restCompanionSaveFailed()).toBe(false);
      });
    });

    /** The default fixture is undamaged, which would make a "cleared the HP" assertion vacuous. */
    function createDamagedComponent() {
      createComponent(of({ ...mockResponse, hitPointMarked: 4 }));
    }

    it('applies the rest optimistically before the save returns', () => {
      createDamagedComponent();

      component.onRestSubmitted(OUTCOME);

      expect(component.markedHp()).toBe(0);
    });

    it('restores the previous values when the save fails', () => {
      createDamagedComponent();
      sheetService().updateCharacterSheet.mockReturnValue(throwError(() => new Error('nope')));

      component.onRestSubmitted(OUTCOME);

      expect(component.markedHp()).toBe(4);
    });

    it('keeps gold saved while the rest was in flight when the rest fails', () => {
      vi.useFakeTimers();
      createDamagedComponent();
      const rest$ = new Subject<CharacterSheetResponse>();
      sheetService().updateCharacterSheet.mockReturnValueOnce(rest$);
      component.onRestSubmitted(OUTCOME);
      component.adjustGold(10);
      vi.advanceTimersByTime(800);

      rest$.error(new Error('nope'));

      expect(component.currentGold()).toBe(60);
    });

    it('shows the Hit Points saved while the rest was in flight when the rest fails', () => {
      vi.useFakeTimers();
      createDamagedComponent();
      const save$ = new Subject<CharacterSheetResponse>();
      const rest$ = new Subject<CharacterSheetResponse>();
      sheetService().updateCharacterSheet.mockReturnValueOnce(save$).mockReturnValueOnce(rest$);
      component.setResourceMarked('hp', 3);
      vi.advanceTimersByTime(800);
      component.onRestSubmitted(OUTCOME);
      save$.next(mockResponse);
      save$.complete();
      sheetService().getCharacterSheet.mockReturnValue(of({ ...mockResponse, hitPointMarked: 3 }));

      rest$.error(new Error('nope'));

      expect(component.markedHp()).toBe(3);
    });

    it('shows a waiting pip change again when the rest fails', () => {
      createDamagedComponent();
      sheetService().updateCharacterSheet.mockReturnValue(throwError(() => new Error('nope')));
      component.setResourceMarked('hp', 3);

      component.onRestSubmitted(OUTCOME);

      expect(component.markedHp()).toBe(3);
    });

    it('reports a failed save so the modal can offer a retry', () => {
      createDamagedComponent();
      sheetService().updateCharacterSheet.mockReturnValue(throwError(() => new Error('nope')));

      component.onRestSubmitted(OUTCOME);

      expect(component.restApply()).toEqual({ status: 'error' });
    });

    it('clears a pending pip override so the debounced save cannot revert the rest', () => {
      createDamagedComponent();
      component.setResourceMarked('hp', 3);

      component.onRestSubmitted(OUTCOME);

      expect(component.markedHp()).toBe(0);
    });

    it('ignores a rest submitted by someone who does not own the sheet', () => {
      configure('1', of(mockResponse), { id: 999 });
      fixture = TestBed.createComponent(CharacterSheetBeta);
      component = fixture.componentInstance;
      fixture.detectChanges();

      component.onRestSubmitted(OUTCOME);

      expect(sheetService().updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('derives the rest tier from the character level', () => {
      createComponent();

      expect(component.restState()?.tier).toBe(3);
    });

    it('starts the rest from a pip marked just now, and counts the Hope slots a companion gives', () => {
      configure('1', of({ ...mockResponse, companionGrantedHopeSlots: 2 }), { id: 1 });
      fixture = TestBed.createComponent(CharacterSheetBeta);
      component = fixture.componentInstance;
      fixture.detectChanges();

      component.setResourceMarked('stress', 3);

      expect(component.restState()).toMatchObject({ stressMarked: 3, hopeCap: mockResponse.hopeMax + 2 });
    });
  });

  describe('Prayer Dice panel', () => {
    const SERAPH_CLASS = {
      id: 40,
      name: 'Seraph',
      classFeatures: [{ id: 4, name: 'Prayer Dice', description: 'Roll d4s each session.' }],
    };

    it('is absent for a character without the Prayer Dice feature', () => {
      createComponent(of({ ...mockResponse, classes: [] }));

      expect(fixture.nativeElement.querySelector('app-prayer-dice-tracker')).toBeNull();
    });

    it('renders for a Seraph', () => {
      createComponent(of({ ...mockResponse, classes: [SERAPH_CLASS] }));

      expect(fixture.nativeElement.querySelector('app-prayer-dice-tracker')).not.toBeNull();
    });

    it('sits directly after the Hope & Stress panel', () => {
      createComponent(of({ ...mockResponse, classes: [SERAPH_CLASS] }));

      const panels: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.panel'));
      const hopeStress = panels.findIndex(p => p.classList.contains('panel--hope-stress'));
      const prayerDice = panels.findIndex(p => p.querySelector('app-prayer-dice-tracker'));

      expect(prayerDice).toBe(hopeStress + 1);
    });

    it('titles the panel Prayer Dice', () => {
      createComponent(of({ ...mockResponse, classes: [SERAPH_CLASS] }));

      const panel = fixture.nativeElement
        .querySelector('app-prayer-dice-tracker')
        ?.closest('.panel');

      expect(panel?.querySelector('.panel__title')?.textContent?.trim()).toContain('Prayer Dice');
    });
  });
});
