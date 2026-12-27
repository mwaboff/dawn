import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError, Subject } from 'rxjs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CharacterSheet } from './character-sheet';
import { BeastformSection } from './components/beastform-section/beastform-section';
import { CharacterSheetService } from '../../core/services/character-sheet.service';
import { AuthService } from '../../core/services/auth.service';
import { CharacterSheetResponse, ClassCardResponse, SubclassCardResponse } from '../create-character/models/character-sheet-api.model';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DiceRollerService } from '../../core/services/dice-roller.service';
import { MartialStanceResponse } from '../../shared/models/martial-stance-api.model';
import { TransformationCardResponse } from '../../shared/models/transformation-card-api.model';
import { TransformationCardService } from '../../shared/services/transformation-card.service';
import { UnsavedChanges } from '../../shared/services/unsaved-changes.service';
import { CompanionService } from '../../shared/services/companion.service';
import { CompanionApiResponse } from '../../shared/models/companion-api.model';
import { ANSWER_TIMEOUT_MS } from '../../shared/utils/save-queue';
import { ResourceTracker } from '../../shared/components/resource-tracker/resource-tracker';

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
  /** Present (even as `''`) means "the backend authorized this viewer to see notes" -- the
   * default fixture represents an authorized owner with nothing written yet. Tests that need an
   * unauthorized viewer must explicitly omit this field rather than set it to `undefined`, so
   * the fixture matches what the backend actually sends (a field that's absent from the JSON,
   * not present-with-value-undefined). */
  notes: '',
  proficiency: 1,
  transformationEnabled: true,
  equippedDomainCardIds: [],
  vaultDomainCardIds: [],
  communityCardIds: [],
  ancestryCardIds: [],
  subclassCardIds: [],
  domainCardIds: [],
  inventoryWeapons: [],
  inventoryArmors: [],
  inventoryItems: [],
  experienceIds: [],
  createdAt: '2026-01-01T00:00:00',
  lastModifiedAt: '2026-01-01T00:00:00',
};

/** A sheet response as an unauthorized viewer would receive it: `notes` genuinely absent from
 * the JSON (not present-with-value-`undefined`), matching what the backend actually sends. */
function sheetWithoutNotes(): CharacterSheetResponse {
  const sheet = { ...mockResponse };
  delete sheet.notes;
  return sheet;
}

describe('CharacterSheet', () => {
  let fixture: ComponentFixture<CharacterSheet>;
  let component: CharacterSheet;
  let mockService: {
    getCharacterSheet: ReturnType<typeof vi.fn>;
    updateCharacterSheet: ReturnType<typeof vi.fn>;
    updateCharacterSheetNotes: ReturnType<typeof vi.fn>;
    createExperience: ReturnType<typeof vi.fn>;
  };
  let mockAuthService: { user: ReturnType<typeof vi.fn>; isAdmin: ReturnType<typeof vi.fn>; isLoggedIn: ReturnType<typeof vi.fn> };
  let diceRollerService: DiceRollerService;
  let diceRollSpy: ReturnType<typeof vi.spyOn>;
  let mockTransformationCardService: { getAllTransformationCards: ReturnType<typeof vi.fn> };
  let mockCompanionService: {
    getCompanions: ReturnType<typeof vi.fn>;
    createCompanion: ReturnType<typeof vi.fn>;
    updateCompanion: ReturnType<typeof vi.fn>;
    deleteCompanion: ReturnType<typeof vi.fn>;
  };

  function createComponent(id: string, serviceResponse = of(mockResponse)) {
    mockService = {
      getCharacterSheet: vi.fn().mockReturnValue(serviceResponse),
      updateCharacterSheet: vi.fn().mockReturnValue(of(mockResponse)),
      updateCharacterSheetNotes: vi.fn().mockReturnValue(of(mockResponse)),
      createExperience: vi.fn().mockReturnValue(of({ id: 1, description: '', modifier: 0 })),
    };
    mockAuthService = {
      user: vi.fn().mockReturnValue({ id: 1, username: 'test', email: 'test@test.com', role: 'USER', createdAt: '', lastModifiedAt: '' }),
      isAdmin: vi.fn().mockReturnValue(false),
      isLoggedIn: vi.fn().mockReturnValue(true),
    };
    mockTransformationCardService = {
      getAllTransformationCards: vi.fn().mockReturnValue(of([])),
    };
    mockCompanionService = {
      getCompanions: vi.fn().mockReturnValue(of([])),
      createCompanion: vi.fn(),
      updateCompanion: vi.fn(),
      deleteCompanion: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [CharacterSheet],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CharacterSheetService, useValue: mockService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: TransformationCardService, useValue: mockTransformationCardService },
        { provide: CompanionService, useValue: mockCompanionService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => id } } },
        },
      ],
    });
    fixture = TestBed.createComponent(CharacterSheet);
    component = fixture.componentInstance;
    diceRollerService = TestBed.inject(DiceRollerService);
    diceRollSpy = vi.spyOn(diceRollerService, 'roll');
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('creates the component', () => {
    createComponent('1');
    fixture.detectChanges();

    expect(component).toBeTruthy();
  });

  it('starts in loading state before detectChanges', () => {
    createComponent('1');

    expect(component.loading()).toBe(true);
    expect(component.error()).toBe(false);
    expect(component.characterSheet()).toBeNull();
  });

  it('shows character name after loading', () => {
    createComponent('1');
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.sheet-name')?.textContent?.trim()).toBe('Aragorn');
  });

  describe('the way to the Journal', () => {
    const link = () => (fixture.nativeElement as HTMLElement).querySelector('.sheet-header a[href="/campaign/7/journal"]');
    const statuses = () => TestBed.inject(HttpTestingController).match(request => request.url.endsWith('/campaigns/7/journal/status'));

    it('is there for the owner of a character in a campaign', () => {
      createComponent('1', of({ ...mockResponse, campaignId: 7 }));
      fixture.detectChanges();
      statuses().forEach(request => request.flush({ role: 'PLAYER', revision: 'r1', hasNews: true }));
      fixture.detectChanges();

      expect(link()!.textContent).toContain('Journal');
    });

    it.each([[2, 7], [1, undefined]])('is not there for owner %i in campaign %s', (ownerId, campaignId) => {
      createComponent('1', of({ ...mockResponse, ownerId, campaignId }));
      fixture.detectChanges();

      expect(statuses()).toHaveLength(0);
      expect(link()).toBeNull();
    });
  });

  it('shows owner name link when ownerName is present', () => {
    createComponent('1', of({ ...mockResponse, ownerName: 'TestUser' }));
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const ownerLink = el.querySelector('.sheet-owner') as HTMLAnchorElement;
    expect(ownerLink).toBeTruthy();
    expect(ownerLink.textContent?.trim()).toBe('by TestUser');
    expect(ownerLink.pathname).toBe('/profile/1');
  });

  it('does not show owner link when ownerName is absent', () => {
    createComponent('1');
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.sheet-owner')).toBeNull();
  });

  it('sets error state for non-numeric ID', () => {
    createComponent('abc');
    fixture.detectChanges();

    expect(component.error()).toBe(true);
    expect(component.loading()).toBe(false);
  });

  it('shows error UI for non-numeric ID', () => {
    createComponent('abc');
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.sheet-error')).toBeTruthy();
    expect(el.querySelector('.error-title')?.textContent?.trim()).toBe('Character Not Found');
  });

  it('sets error state on service error', () => {
    createComponent('1', throwError(() => new Error('Server error')));
    fixture.detectChanges();

    expect(component.error()).toBe(true);
    expect(component.loading()).toBe(false);
  });

  it('shows error UI on service error', () => {
    createComponent('1', throwError(() => new Error('Server error')));
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.sheet-error')).toBeTruthy();
  });

  it('calls service with correct ID and expand fields', () => {
    createComponent('42');
    fixture.detectChanges();

    expect(mockService.getCharacterSheet).toHaveBeenCalledWith(42, [
      'experiences',
      'communityCards',
      'ancestryCards',
      'class',
      'subclassCards',
      'domainCards',
      'inventoryWeapons',
      'inventoryArmors',
      'inventoryItems',
      'features',
      'questions',
      'costTags',
      'modifiers',
      'transformationCard',
      'knownMartialStances',
      'activeMartialStance',
    ]);
  });

  it('does not call service for invalid ID', () => {
    createComponent('not-a-number');
    fixture.detectChanges();

    expect(mockService.getCharacterSheet).not.toHaveBeenCalled();
  });

  it('formatModifier formats positive values with +', () => {
    createComponent('1');
    fixture.detectChanges();

    expect(component.formatModifier(2)).toBe('+2');
  });

  it('formatModifier formats negative values', () => {
    createComponent('1');
    fixture.detectChanges();

    expect(component.formatModifier(-1)).toBe('-1');
  });

  it('formatModifier formats zero as +0', () => {
    createComponent('1');
    fixture.detectChanges();

    expect(component.formatModifier(0)).toBe('+0');
  });

  describe('card expansion', () => {
    it('isCardExpanded returns false by default', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.isCardExpanded(1)).toBe(false);
    });

    it('toggleCard expands a collapsed card', () => {
      createComponent('1');
      fixture.detectChanges();

      component.toggleCard(5);

      expect(component.isCardExpanded(5)).toBe(true);
    });

    it('toggleCard collapses an expanded card', () => {
      createComponent('1');
      fixture.detectChanges();

      component.toggleCard(5);
      component.toggleCard(5);

      expect(component.isCardExpanded(5)).toBe(false);
    });

    it('toggling card X does not affect card Y', () => {
      createComponent('1');
      fixture.detectChanges();

      component.toggleCard(5);

      expect(component.isCardExpanded(5)).toBe(true);
      expect(component.isCardExpanded(10)).toBe(false);
    });
  });

  describe('resource tracking', () => {
    it('markedHp defaults to sheet hitPointMarked', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.markedHp()).toBe(0);
    });

    it('setResourceMarked sets hp to the given value', () => {
      createComponent('1');
      fixture.detectChanges();

      component.setResourceMarked('hp', 3);

      expect(component.markedHp()).toBe(3);
    });

    it('setResourceMarked sets stress independently of hp', () => {
      createComponent('1');
      fixture.detectChanges();

      component.setResourceMarked('stress', 2);

      expect(component.markedStress()).toBe(2);
      expect(component.markedHp()).toBe(0);
    });

    it('setResourceMarked sets hope independently', () => {
      createComponent('1');
      fixture.detectChanges();

      component.setResourceMarked('hope', 1);

      expect(component.markedHope()).toBe(1);
    });

    it('setResourceMarked sets armor independently', () => {
      createComponent('1');
      fixture.detectChanges();

      component.setResourceMarked('armor', 4);

      expect(component.markedArmor()).toBe(4);
    });
  });

  describe('resource tracker wiring', () => {
    it('renders a resource tracker for HP with the sheet max and current marked value', () => {
      createComponent('1');
      fixture.detectChanges();

      const child = fixture.debugElement.query(By.directive(ResourceTracker));
      expect(child.componentInstance.max()).toBe(10);
      expect(child.componentInstance.marked()).toBe(0);
    });

    it('renders resource trackers for HP, Armor, Hope, and Stress', () => {
      createComponent('1');
      fixture.detectChanges();

      const trackers = fixture.debugElement.queryAll(By.directive(ResourceTracker));
      expect(trackers.length).toBe(4);
    });

    it('renders an additional Focus resource tracker when martial stances are shown', () => {
      const martialArtistSubclass: SubclassCardResponse = {
        id: 10,
        name: 'Martial Artist',
        features: [{ id: 1, name: 'Stance Fighter', description: 'Choose a stance.' }],
      };
      createComponent('1', of({ ...mockResponse, subclassCards: [martialArtistSubclass], focusMax: 6, focusMarked: 0 }));
      fixture.detectChanges();

      const trackers = fixture.debugElement.queryAll(By.directive(ResourceTracker));
      expect(trackers.length).toBe(5);
    });

    it('updates markedHp when the HP tracker emits markedChange', () => {
      createComponent('1');
      fixture.detectChanges();

      const child = fixture.debugElement.query(By.directive(ResourceTracker));
      child.componentInstance.markedChange.emit(6);

      expect(component.markedHp()).toBe(6);
    });
  });

  describe('gold management', () => {
    it('currentGold defaults to sheet gold value', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.currentGold()).toBe(50);
    });

    it('adjustGold adds a handful (1)', () => {
      createComponent('1');
      fixture.detectChanges();

      component.adjustGold(1);

      expect(component.currentGold()).toBe(51);
    });

    it('adjustGold adds a bag (10)', () => {
      createComponent('1');
      fixture.detectChanges();

      component.adjustGold(10);

      expect(component.currentGold()).toBe(60);
    });

    it('adjustGold adds a chest (100)', () => {
      createComponent('1');
      fixture.detectChanges();

      component.adjustGold(100);

      expect(component.currentGold()).toBe(150);
    });

    it('adjustGold subtracts a handful (1)', () => {
      createComponent('1');
      fixture.detectChanges();

      component.adjustGold(-1);

      expect(component.currentGold()).toBe(49);
    });

    it('adjustGold accumulates multiple adjustments', () => {
      createComponent('1');
      fixture.detectChanges();

      component.adjustGold(10);
      component.adjustGold(100);
      component.adjustGold(-1);

      expect(component.currentGold()).toBe(159);
    });

    it('adjustGold allows negative gold total', () => {
      createComponent('1');
      fixture.detectChanges();

      component.adjustGold(-100);

      expect(component.currentGold()).toBe(-50);
    });

    it('renders the gold total in the DOM', () => {
      createComponent('1');
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.gold-total__value')?.textContent?.trim()).toBe('50');
    });

    it('renders six gold denomination buttons', () => {
      createComponent('1');
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelectorAll('.gold-btn').length).toBe(6);
    });

    it('applies negative class when gold is below zero', () => {
      createComponent('1');
      fixture.detectChanges();

      component.adjustGold(-100);
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.gold-total__value--negative')).toBeTruthy();
    });
  });

  describe('getSubSkills', () => {
    it('returns correct sub-skills for Agility', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.getSubSkills('Agility')).toEqual(['Sprint', 'Leap', 'Maneuver']);
    });

    it('returns empty array for unknown trait name', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.getSubSkills('Unknown')).toEqual([]);
    });
  });

  describe('isOwner', () => {
    it('returns true when user id matches sheet ownerId', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.isOwner()).toBe(true);
    });

    it('returns false when user id does not match sheet ownerId', () => {
      createComponent('1');
      mockAuthService.user.mockReturnValue({ id: 999, username: 'other', email: 'other@test.com', role: 'USER', createdAt: '', lastModifiedAt: '' });
      fixture.detectChanges();

      expect(component.isOwner()).toBe(false);
    });

    it('returns false when no user is logged in', () => {
      createComponent('1');
      mockAuthService.user.mockReturnValue(null);
      fixture.detectChanges();

      expect(component.isOwner()).toBe(false);
    });
  });

  describe('canLevelUp', () => {
    it('returns true when owner and level < 10', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.canLevelUp()).toBe(true);
    });

    it('returns false when level is 10', () => {
      const maxLevelResponse = { ...mockResponse, level: 10 };
      createComponent('1', of(maxLevelResponse));
      fixture.detectChanges();

      expect(component.canLevelUp()).toBe(false);
    });

    it('returns false when not owner', () => {
      createComponent('1');
      mockAuthService.user.mockReturnValue({ id: 999, username: 'other', email: 'other@test.com', role: 'USER', createdAt: '', lastModifiedAt: '' });
      fixture.detectChanges();

      expect(component.canLevelUp()).toBe(false);
    });
  });

  describe('canLevelDown', () => {
    it('returns true when owner and level is 10', () => {
      const maxLevelResponse = { ...mockResponse, level: 10 };
      createComponent('1', of(maxLevelResponse));
      fixture.detectChanges();

      expect(component.canLevelDown()).toBe(true);
    });

    it('returns false when level is below 10', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.canLevelDown()).toBe(false);
    });

    it('returns false when not owner', () => {
      const maxLevelResponse = { ...mockResponse, level: 10 };
      createComponent('1', of(maxLevelResponse));
      mockAuthService.user.mockReturnValue({ id: 999, username: 'other', email: 'other@test.com', role: 'USER', createdAt: '', lastModifiedAt: '' });
      fixture.detectChanges();

      expect(component.canLevelDown()).toBe(false);
    });
  });

  describe('level up button', () => {
    it('renders when canLevelUp is true', () => {
      createComponent('1');
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.level-up-btn')).toBeTruthy();
    });

    it('is hidden when canLevelUp is false', () => {
      createComponent('1');
      mockAuthService.user.mockReturnValue(null);
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.level-up-btn')).toBeNull();
    });

    it('level-up link has correct href', () => {
      createComponent('1');
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      const link = el.querySelector('.level-up-btn') as HTMLAnchorElement;
      expect(link).toBeTruthy();
      expect(link.pathname).toBe('/character/1/level-up');
    });

    it('does not show Level+ at level 10', () => {
      const maxLevelResponse = { ...mockResponse, level: 10 };
      createComponent('1', of(maxLevelResponse));
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.level-up-btn')).toBeNull();
    });
  });

  describe('level down button', () => {
    it('renders when canLevelDown is true (level 10)', () => {
      const maxLevelResponse = { ...mockResponse, level: 10 };
      createComponent('1', of(maxLevelResponse));
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      const btn = el.querySelector('.level-down-btn');
      expect(btn).toBeTruthy();
      expect(btn?.textContent?.trim()).toBe('Level-');
    });

    it('is hidden when level is below 10', () => {
      createComponent('1');
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.level-down-btn')).toBeNull();
    });

    it('level-down link has correct href', () => {
      const maxLevelResponse = { ...mockResponse, level: 10 };
      createComponent('1', of(maxLevelResponse));
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      const link = el.querySelector('.level-down-btn') as HTMLAnchorElement;
      expect(link).toBeTruthy();
      expect(link.pathname).toBe('/character/1/level-down');
    });

    it('level badge has can-level class at level 10', () => {
      const maxLevelResponse = { ...mockResponse, level: 10 };
      createComponent('1', of(maxLevelResponse));
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.level-badge--can-level')).toBeTruthy();
    });
  });

  describe('domain card swap', () => {
    const domainSheetResponse: CharacterSheetResponse = {
      ...mockResponse,
      equippedDomainCardIds: [10, 11],
      vaultDomainCardIds: [12],
      domainCards: [
        { id: 10, name: 'Fireball', features: [] },
        { id: 11, name: 'Ice Shield', features: [] },
        { id: 12, name: 'Wind Rush', features: [] },
      ],
    };

    it('onVaultCard moves card from equipped to vault', () => {
      createComponent('1', of(domainSheetResponse));
      fixture.detectChanges();

      component.onVaultCard(10);

      const sheet = component.characterSheet()!;
      expect(sheet.equippedDomainCards.map(c => c.id)).toEqual([11]);
      expect(sheet.vaultDomainCards.map(c => c.id)).toEqual([12, 10]);
    });

    it('onVaultCard calls updateCharacterSheet with new IDs', () => {
      createComponent('1', of(domainSheetResponse));
      fixture.detectChanges();

      component.onVaultCard(10);

      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        equippedDomainCardIds: [11],
        vaultDomainCardIds: [12, 10],
      });
    });

    it('onEquipCard moves card from vault to equipped', () => {
      createComponent('1', of(domainSheetResponse));
      fixture.detectChanges();

      component.onEquipCard(12);

      const sheet = component.characterSheet()!;
      expect(sheet.equippedDomainCards.map(c => c.id)).toEqual([10, 11, 12]);
      expect(sheet.vaultDomainCards).toEqual([]);
    });

    it('canEquipCard returns true when below max', () => {
      createComponent('1', of(domainSheetResponse));
      fixture.detectChanges();

      expect(component.canEquipCard()).toBe(true);
    });

    it('canEquipCard returns false when at max', () => {
      const fullSheet: CharacterSheetResponse = {
        ...mockResponse,
        equippedDomainCardIds: [1, 2, 3, 4, 5],
        vaultDomainCardIds: [6],
        domainCards: [
          { id: 1, name: 'A', features: [] },
          { id: 2, name: 'B', features: [] },
          { id: 3, name: 'C', features: [] },
          { id: 4, name: 'D', features: [] },
          { id: 5, name: 'E', features: [] },
          { id: 6, name: 'F', features: [] },
        ],
      };
      createComponent('1', of(fullSheet));
      fixture.detectChanges();

      expect(component.canEquipCard()).toBe(false);
    });

    it('onEquipCard does nothing when at max equipped', () => {
      const fullSheet: CharacterSheetResponse = {
        ...mockResponse,
        equippedDomainCardIds: [1, 2, 3, 4, 5],
        vaultDomainCardIds: [6],
        domainCards: [
          { id: 1, name: 'A', features: [] },
          { id: 2, name: 'B', features: [] },
          { id: 3, name: 'C', features: [] },
          { id: 4, name: 'D', features: [] },
          { id: 5, name: 'E', features: [] },
          { id: 6, name: 'F', features: [] },
        ],
      };
      createComponent('1', of(fullSheet));
      fixture.detectChanges();

      component.onEquipCard(6);

      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    describe('restricted domain cards (SRD vs. paid-expansion content gating)', () => {
      const restrictedSheetResponse: CharacterSheetResponse = {
        ...mockResponse,
        equippedDomainCardIds: [10],
        vaultDomainCardIds: [12],
        domainCards: [
          { id: 10, name: 'Content Not Available', features: [], restricted: true, expansionName: 'Hope & Fear' },
          { id: 12, name: 'Content Not Available', features: [], restricted: true, expansionName: 'Hope & Fear' },
        ],
      };

      it('offers no Equip action on a restricted vaulted card -- activating rules the player cannot see', () => {
        createComponent('1', of(restrictedSheetResponse));
        fixture.detectChanges();

        const vaultSection = fixture.nativeElement.querySelector('.vault-section');
        expect(vaultSection.querySelector('app-restricted-card-placeholder')).toBeTruthy();
        expect(vaultSection.querySelector('.card-swap-btn--equip')).toBeFalsy();
      });

      it('still offers the Vault action on a restricted equipped card -- the removal exception', () => {
        createComponent('1', of(restrictedSheetResponse));
        fixture.detectChanges();

        const cardsSection = fixture.nativeElement.querySelector('.cards-section');
        const placeholder = cardsSection.querySelector('app-restricted-card-placeholder');
        expect(placeholder).toBeTruthy();
        const vaultBtn = placeholder.querySelector('.card-swap-btn--vault');
        expect(vaultBtn).toBeTruthy();
        expect(vaultBtn.textContent).toContain('Vault');
      });
    });
  });

  describe('header stats for a restricted equipped armor (SRD vs. paid-expansion content gating)', () => {
    // Armor score/Major/Severe Damage Threshold are all derived from the equipped armor's own
    // base numbers, which `mapToCharacterSheetView` falls back to 0 for internally (see that
    // mapper's own spec) once the armor is restricted. That fallback must never reach the player
    // as the literal displayed number -- a "0" there reads as fact, not as "we don't know".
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
      createComponent('1', of(restrictedArmorResponse));
      fixture.detectChanges();

      const armorShield = shieldFor('Armor');
      expect(armorShield.querySelector('.shield__value--locked app-lock-icon')).toBeTruthy();
      expect(armorShield.textContent?.trim()).not.toContain('0');
    });

    it('does not render the Armor score as plain "0" text anywhere in the shield', () => {
      createComponent('1', of(restrictedArmorResponse));
      fixture.detectChanges();

      const armorShield = shieldFor('Armor');
      expect(armorShield.querySelector('.shield__value:not(.shield__value--locked)')).toBeFalsy();
    });

    it('shows a lock icon for Major and Severe Damage Threshold instead of level-only numbers presented as fact', () => {
      createComponent('1', of(restrictedArmorResponse));
      fixture.detectChanges();

      const markers = fixture.nativeElement.querySelectorAll('.damage-marker__value--locked app-lock-icon');
      expect(markers.length).toBe(2);
      expect(fixture.nativeElement.querySelector('.damage-marker__value:not(.damage-marker__value--locked)')).toBeFalsy();
    });

    it('gives the locked Armor score badge an accessible label mentioning the expansion, not just an icon', () => {
      createComponent('1', of(restrictedArmorResponse));
      fixture.detectChanges();

      const label = shieldFor('Armor').querySelector('.shield__value--locked')?.getAttribute('aria-label');
      expect(label).toContain('Armor score unavailable');
      expect(label).toContain('Hope & Fear');
    });

    it('shows real numbers, not lock icons, once the equipped armor is unrestricted', () => {
      createComponent('1', of({
        ...mockResponse,
        inventoryArmors: [{ id: 200, armorId: 20, equipped: true, armor: { id: 20, name: 'Chainmail', baseScore: 4, features: [] } }],
      }));
      fixture.detectChanges();

      expect(shieldFor('Armor').querySelector('.shield__value--locked')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.damage-marker__value--locked')).toBeFalsy();
    });

    it('sets armorInsteadUnavailableReason (for the companion "mark Armor instead" offer) when armor is restricted', () => {
      createComponent('1', of(restrictedArmorResponse));
      fixture.detectChanges();

      expect(component.armorInsteadUnavailableReason()).toContain('Mark Armor Instead unavailable');
      expect(component.armorInsteadUnavailableReason()).toContain('Hope & Fear');
    });

    it('reports no companion Armor slot while armor is restricted, even when an ARMOR_SCORE modifier keeps the score above zero', () => {
      // The offer used to be gated on `armorScore.modified` alone, on the assumption that a
      // restricted armor always drives it to the mapper's 0 fallback. ARMOR_SCORE modifiers exist
      // independently of equipped armor -- the Hope & Fear ancestry feature grants a permanent +1 --
      // so the score can be non-zero while the armor itself is unreadable. Gated on the number
      // alone, the offer stayed enabled and the click was swallowed by the handler's guard: neither
      // Stress nor Armor marked, prompt dismissed, nothing shown to the player.
      createComponent('1', of({
        ...restrictedArmorResponse,
        ancestryCards: [{
          id: 30, name: 'Ancestry',
          features: [{
            id: 40, name: '+1 Armor Score', description: 'Gain a permanent +1 bonus to your Armor Score.',
            modifiers: [{ target: 'ARMOR_SCORE', operation: 'ADD', value: 1 }],
          }],
        }],
      } as CharacterSheetResponse));
      fixture.detectChanges();

      expect(component.characterSheet()?.armorScore.modified).toBe(1);
      expect(component.companionArmorAvailable()).toBe(false);
    });

    it('offers a companion Armor slot when the score is above zero and the armor is not restricted', () => {
      createComponent('1', of({
        ...mockResponse,
        inventoryArmors: [{ id: 200, armorId: 20, equipped: true, armor: { id: 20, name: 'Chainmail', baseScore: 4, features: [] } }],
      }));
      fixture.detectChanges();

      expect(component.companionArmorAvailable()).toBe(true);
    });

    it('leaves armorInsteadUnavailableReason null once armor is unrestricted', () => {
      createComponent('1', of({
        ...mockResponse,
        inventoryArmors: [{ id: 200, armorId: 20, equipped: true, armor: { id: 20, name: 'Chainmail', baseScore: 4, features: [] } }],
      }));
      fixture.detectChanges();

      expect(component.armorInsteadUnavailableReason()).toBeNull();
    });

    it('no-ops onCompanionMarkArmorInstead as defense in depth while armor is restricted', () => {
      // `setResourceMarked` debounces its actual save, so the reliable, synchronous signal to
      // check is `markedArmor()` itself -- the guard should leave it untouched, not just leave the
      // (already-async) save call unobserved within this test.
      createComponent('1', of(restrictedArmorResponse));
      fixture.detectChanges();
      const before = component.markedArmor();

      component.onCompanionMarkArmorInstead();

      expect(component.markedArmor()).toBe(before);
    });
  });

  describe('equipment equip/unequip', () => {
    const weaponResponse = {
      ...mockResponse,
      inventoryWeapons: [
        { id: 100, weaponId: 100, equipped: true, slot: 'PRIMARY' as const, weapon: { id: 100, name: 'Longsword', trait: 'Strength', range: 'Melee', burden: 'One-handed', features: [] } },
        { id: 101, weaponId: 101, equipped: false, weapon: { id: 101, name: 'Shortbow', trait: 'Finesse', range: 'Ranged', burden: 'Two-handed', features: [] } },
      ],
    };

    const armorResponse = {
      ...mockResponse,
      inventoryArmors: [
        { id: 200, armorId: 200, equipped: true, armor: { id: 200, name: 'Chainmail', baseScore: 5, features: [] } },
        { id: 201, armorId: 201, equipped: false, armor: { id: 201, name: 'Leather', baseScore: 3, features: [] } },
      ],
    };

    it('isWeaponEquipped returns primary for equipped primary weapon', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      expect(component.isWeaponEquipped(100)).toBe('primary');
    });

    it('isWeaponEquipped returns null for unequipped weapon', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      expect(component.isWeaponEquipped(101)).toBeNull();
    });

    it('isArmorEquipped returns true for equipped armor', () => {
      createComponent('1', of(armorResponse));
      fixture.detectChanges();

      expect(component.isArmorEquipped(200)).toBe(true);
    });

    it('isArmorEquipped returns false for unequipped armor', () => {
      createComponent('1', of(armorResponse));
      fixture.detectChanges();

      expect(component.isArmorEquipped(201)).toBe(false);
    });

    it('canEquipPrimaryWeapon returns false when primary slot is occupied', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      expect(component.canEquipPrimaryWeapon()).toBe(false);
    });

    it('canEquipPrimaryWeapon returns true when primary slot is empty', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.canEquipPrimaryWeapon()).toBe(true);
    });

    it('canEquipArmor returns false when armor slot is occupied', () => {
      createComponent('1', of(armorResponse));
      fixture.detectChanges();

      expect(component.canEquipArmor()).toBe(false);
    });

    it('canEquipArmor returns true when armor slot is empty', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.canEquipArmor()).toBe(true);
    });

    it('onEquipWeapon equips weapon to primary slot and calls service', () => {
      const unequippedResponse = {
        ...weaponResponse,
        inventoryWeapons: weaponResponse.inventoryWeapons.map(w => ({ ...w, equipped: false, slot: undefined })),
      };
      createComponent('1', of(unequippedResponse));
      fixture.detectChanges();

      component.onEquipWeapon({ weaponId: 100, inventoryEntryId: 100, slot: 'primary' });

      const sheet = component.characterSheet()!;
      expect(sheet.activePrimaryWeapon?.id).toBe(100);
      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
      inventoryWeapons: [
        { weaponId: 100, equipped: true, slot: 'PRIMARY' },
        { weaponId: 101, equipped: false },
      ],
    });
    });

    it('onEquipWeapon equips weapon to secondary slot and calls service', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      component.onEquipWeapon({ weaponId: 101, inventoryEntryId: 101, slot: 'secondary' });

      const sheet = component.characterSheet()!;
      expect(sheet.activeSecondaryWeapon?.id).toBe(101);
      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        inventoryWeapons: [
          { weaponId: 100, equipped: true, slot: 'PRIMARY' },
          { weaponId: 101, equipped: true, slot: 'SECONDARY' },
        ],
      });
    });

    it('onUnequipWeapon clears primary slot and calls service', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      component.onUnequipWeapon('primary');

      const sheet = component.characterSheet()!;
      expect(sheet.activePrimaryWeapon).toBeNull();
      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
      inventoryWeapons: [
        { weaponId: 100, equipped: false },
        { weaponId: 101, equipped: false },
      ],
    });
    });

    it('onEquipArmor equips armor and calls service', () => {
      const unequippedArmorResponse = {
        ...armorResponse,
        inventoryArmors: armorResponse.inventoryArmors.map(a => ({ ...a, equipped: false })),
      };
      createComponent('1', of(unequippedArmorResponse));
      fixture.detectChanges();

      component.onEquipArmor({ armorId: 200, inventoryEntryId: 200 });

      const sheet = component.characterSheet()!;
      expect(sheet.activeArmor?.id).toBe(200);
      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
      inventoryArmors: [
        { armorId: 200, equipped: true },
        { armorId: 201, equipped: false },
      ],
    });
    });

    it('onUnequipArmor clears armor and calls service', () => {
      createComponent('1', of(armorResponse));
      fixture.detectChanges();

      component.onUnequipArmor();

      const sheet = component.characterSheet()!;
      expect(sheet.activeArmor).toBeNull();
      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
      inventoryArmors: [
        { armorId: 200, equipped: false },
        { armorId: 201, equipped: false },
      ],
    });
    });

    it('onEquipWeapon reverts on error', () => {
      const unequippedResponse = {
        ...weaponResponse,
        inventoryWeapons: weaponResponse.inventoryWeapons.map(w => ({ ...w, equipped: false, slot: undefined })),
      };
      createComponent('1', of(unequippedResponse));
      mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));
      fixture.detectChanges();

      component.onEquipWeapon({ weaponId: 100, inventoryEntryId: 100, slot: 'primary' });

      const sheet = component.characterSheet()!;
      expect(sheet.activePrimaryWeapon).toBeNull();
    });

    it('onUnequipArmor reverts on error', () => {
      createComponent('1', of(armorResponse));
      mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));
      fixture.detectChanges();

      component.onUnequipArmor();

      const sheet = component.characterSheet()!;
      expect(sheet.activeArmor?.id).toBe(200);
    });

    it('onEquipWeapon prevents re-equipping an already-equipped entry', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      component.onEquipWeapon({ weaponId: 100, inventoryEntryId: 100, slot: 'secondary' });

      const sheet = component.characterSheet()!;
      expect(sheet.activeSecondaryWeapon).toBeNull();
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('renders equipped badge for equipped weapon in inventory', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      const badges = Array.from(el.querySelectorAll('app-inventory-item-row .equipment-card__badge'));
      const primary = badges.find(b => b.textContent?.trim() === 'Primary');
      expect(primary).toBeTruthy();
    });

    it('renders equip buttons for unequipped weapon', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      const equipBtns = el.querySelectorAll('.card-swap-btn--equip');
      expect(equipBtns.length).toBeGreaterThanOrEqual(2);
    });

    it('renders unequip button for equipped weapon', () => {
      createComponent('1', of(weaponResponse));
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      const unequipBtn = el.querySelector('.card-swap-btn--vault');
      expect(unequipBtn).toBeTruthy();
      expect(unequipBtn?.textContent).toContain('Unequip');
    });
  });

  describe('inventory add/remove', () => {
    it('allows adding the same weapon twice and calls the service each time', () => {
      createComponent('1');
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockReturnValue(of(mockResponse));

      const weapon = { id: 42, name: 'Shortbow' } as unknown;
      component.onAddInventoryItem({ type: 'weapon', item: weapon });
      component.onAddInventoryItem({ type: 'weapon', item: weapon });

      expect(mockService.updateCharacterSheet).toHaveBeenCalledTimes(2);
    });

    it('clears inventoryError and refetches the sheet on successful add', () => {
      createComponent('1');
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockReturnValue(of(mockResponse));
      mockService.getCharacterSheet.mockClear();

      component.onAddInventoryItem({ type: 'weapon', item: { id: 42, name: 'Shortbow' } as unknown });

      expect(component.inventoryError()).toBeNull();
      expect(mockService.getCharacterSheet).toHaveBeenCalled();
    });

    it('sets inventoryError and rolls back optimistic state on add failure', () => {
      createComponent('1');
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));

      component.onAddInventoryItem({ type: 'armor', item: { id: 42, name: 'Plate' } as unknown });

      expect(component.inventoryError()).toContain('Could not add armor');
      expect(component.characterSheet()!.inventoryArmors.length).toBe(0);
    });

    it('removes a weapon entry by inventoryEntryId and filters out only that row', () => {
      const responseWithTwoBows: CharacterSheetResponse = {
        ...mockResponse,
        inventoryWeapons: [
          { id: 101, weaponId: 7, equipped: false, weapon: { id: 7, name: 'Shortbow' } as never },
          { id: 102, weaponId: 7, equipped: false, weapon: { id: 7, name: 'Shortbow' } as never },
        ],
      };
      createComponent('1', of(responseWithTwoBows));
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockReturnValue(of(responseWithTwoBows));

      component.onRemoveInventoryItem({ type: 'weapon', inventoryEntryId: 101 });

      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        inventoryWeapons: [
          { weaponId: 7, equipped: false },
        ],
      });
    });

    it('leaves the sheet for the item builder when a row asks to edit its own homebrew', () => {
      createComponent('1');
      fixture.detectChanges();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      component.onEditInventoryItem({ type: 'armor', itemId: 7 });

      expect(navigate).toHaveBeenCalledWith(['/items/armor/7/edit'], {
        queryParams: { returnTo: expect.any(String) },
      });
    });

    it('routes an edit by the item id, not the inventory entry id', () => {
      createComponent('1');
      fixture.detectChanges();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      component.onEditInventoryItem({ type: 'loot', itemId: 12 });

      expect(navigate).toHaveBeenCalledWith(['/items/loot/12/edit'], {
        queryParams: { returnTo: expect.any(String) },
      });
    });

    it('tells the builder where to come back to, so leaving an edit returns to this sheet', () => {
      createComponent('1');
      fixture.detectChanges();
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      component.onEditInventoryItem({ type: 'weapon', itemId: 3 });

      expect(navigate).toHaveBeenCalledWith(['/items/weapon/3/edit'], {
        queryParams: { returnTo: router.url },
      });
    });

    it('opens the create-item modal on the kind the inventory asked for', () => {
      createComponent('1');
      fixture.detectChanges();

      component.setCreatingItemKind('armor');

      expect(component.creatingItemKind()).toBe('armor');
    });

    it('closes the create-item modal when dismissed', () => {
      createComponent('1');
      fixture.detectChanges();
      component.setCreatingItemKind('weapon');

      component.setCreatingItemKind(null);

      expect(component.creatingItemKind()).toBeNull();
    });

    it('adds a freshly created item through the same inventory save as a catalogue pick', () => {
      createComponent('1');
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockReturnValue(of(mockResponse));
      component.setCreatingItemKind('weapon');

      component.onCustomItemCreated({
        type: 'weapon',
        item: { id: 42, name: 'Hearthblade' } as never,
      });

      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        inventoryWeapons: [{ weaponId: 42, equipped: false }],
      });
      expect(component.creatingItemKind()).toBeNull();
    });

    it('surfaces a failed save of a created item on the inventory banner', () => {
      createComponent('1');
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));

      component.onCustomItemCreated({ type: 'loot', item: { id: 9, name: 'Elixir' } as never });

      expect(component.inventoryError()).toContain('Could not add loot');
    });

    it('onDismissInventoryError clears the error signal', () => {
      createComponent('1');
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));
      component.onAddInventoryItem({ type: 'loot', item: { id: 1, name: 'Potion' } as unknown });
      expect(component.inventoryError()).not.toBeNull();

      component.onDismissInventoryError();

      expect(component.inventoryError()).toBeNull();
    });
  });

  describe('debounced resource saving', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('setResourceMarked triggers updateCharacterSheet after debounce for HP', () => {
      const saveResponse$ = new Subject<CharacterSheetResponse>();
      createComponent('1');
      mockService.updateCharacterSheet.mockReturnValue(saveResponse$.asObservable());
      fixture.detectChanges();

      component.setResourceMarked('hp', 3);
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();

      vi.advanceTimersByTime(800);
      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        hitPointMarked: 3,
      });
    });

    describe('for a player who signs out', () => {
      let saveResponse$: Subject<CharacterSheetResponse>;

      beforeEach(() => {
        saveResponse$ = new Subject<CharacterSheetResponse>();
        createComponent('1');
        mockService.updateCharacterSheet.mockReturnValue(saveResponse$.asObservable());
        fixture.detectChanges();
        component.setResourceMarked('hp', 3);
      });

      it('names a change from the click on, and sends it without the pause', () => {
        const changes = TestBed.inject(UnsavedChanges);
        expect(changes.isSaving()).toBe(true);
        expect(changes.text()).toBe(`${mockResponse.name} (HP)`);

        component.saveTyped();
        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { hitPointMarked: 3 });

        saveResponse$.next(mockResponse);
        saveResponse$.complete();
        vi.advanceTimersByTime(800);
        expect(component.isSaving()).toBe(false);
        expect(component.unsavedText()).toBe('');
        expect(mockService.updateCharacterSheet).toHaveBeenCalledTimes(1);
      });

      it('still names a change that failed', () => {
        component.saveTyped();
        saveResponse$.error(new Error('no'));

        component.setResourceMarked('stress', 1);
        expect(TestBed.inject(UnsavedChanges).text()).toBe(`${mockResponse.name} (HP, Stress)`);
      });

      it('no longer names it once it has been saved after all', () => {
        component.saveTyped();
        saveResponse$.error(new Error('no'));

        mockService.updateCharacterSheet.mockReturnValue(of(mockResponse));
        component.setResourceMarked('hp', 3);
        component.saveTyped();

        expect(component.unsavedText()).toBe('');
      });
    });

    it('batches rapid HP toggles into a single save', () => {
      const saveResponse$ = new Subject<CharacterSheetResponse>();
      createComponent('1');
      mockService.updateCharacterSheet.mockReturnValue(saveResponse$.asObservable());
      fixture.detectChanges();

      component.setResourceMarked('hp', 3);
      component.setResourceMarked('hp', 5);
      component.setResourceMarked('hp', 7);

      vi.advanceTimersByTime(800);
      expect(mockService.updateCharacterSheet).toHaveBeenCalledTimes(1);
      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        hitPointMarked: 7,
      });
    });

    it('isSavingHealth is true while save is in flight', () => {
      const saveResponse$ = new Subject<CharacterSheetResponse>();
      createComponent('1');
      mockService.updateCharacterSheet.mockReturnValue(saveResponse$.asObservable());
      fixture.detectChanges();

      component.setResourceMarked('hp', 3);
      vi.advanceTimersByTime(800);

      expect(component.isSavingHealth()).toBe(true);

      saveResponse$.next(mockResponse);
      saveResponse$.complete();

      expect(component.isSavingHealth()).toBe(false);
    });

    it('adjustGold triggers updateCharacterSheet after debounce', () => {
      const saveResponse$ = new Subject<CharacterSheetResponse>();
      createComponent('1');
      mockService.updateCharacterSheet.mockReturnValue(saveResponse$.asObservable());
      fixture.detectChanges();

      component.adjustGold(10);
      vi.advanceTimersByTime(800);

      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        gold: 60,
      });
    });

    it('changes and saves nothing for somebody who only reads the sheet', () => {
      createComponent('1');
      mockAuthService.user.mockReturnValue({ id: 999, username: 'other', email: 'other@test.com', role: 'USER', createdAt: '', lastModifiedAt: '' });
      fixture.detectChanges();
      const before = component.markedHp();

      component.setResourceMarked('hp', before + 1);
      vi.advanceTimersByTime(800);

      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
      expect(component.markedHp()).toBe(before);
      expect(component.canLeave()).toBe(true);
      expect(component.unsavedText()).toBe('');
    });

    it('setResourceMarked for hope triggers hopeStress save pipeline', () => {
      const saveResponse$ = new Subject<CharacterSheetResponse>();
      createComponent('1');
      mockService.updateCharacterSheet.mockReturnValue(saveResponse$.asObservable());
      fixture.detectChanges();

      component.setResourceMarked('hope', 2);
      vi.advanceTimersByTime(800);

      expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        hopeMarked: 2,
      });
    });
  });

  describe('saved values when the sheet is rebuilt', () => {
    const loadedSheet: CharacterSheetResponse = {
      ...mockResponse,
      equippedDomainCardIds: [10, 11],
      vaultDomainCardIds: [12],
      domainCards: [
        { id: 10, name: 'Fireball', features: [] },
        { id: 11, name: 'Ice Shield', features: [] },
        { id: 12, name: 'Wind Rush', features: [] },
      ],
      inventoryWeapons: [
        { id: 100, weaponId: 100, equipped: false, weapon: { id: 100, name: 'Longsword', features: [] } },
      ],
    };

    beforeEach(() => {
      vi.useFakeTimers();
      createComponent('1', of(loadedSheet));
      fixture.detectChanges();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function equipWeapon(): void {
      component.onEquipWeapon({ weaponId: 100, inventoryEntryId: 100, slot: 'primary' });
    }

    function saveResource(resource: 'hp' | 'stress' | 'hope' | 'armor', value: number): void {
      component.setResourceMarked(resource, value);
      vi.advanceTimersByTime(800);
    }

    /** Leaves the next sheet update unanswered until the test settles it. */
    function holdNextUpdate(): Subject<CharacterSheetResponse> {
      const response$ = new Subject<CharacterSheetResponse>();
      mockService.updateCharacterSheet.mockReturnValueOnce(response$);
      return response$;
    }

    it.each([
      ['hp', () => component.markedHp()],
      ['armor', () => component.markedArmor()],
      ['hope', () => component.markedHope()],
      ['stress', () => component.markedStress()],
    ] as const)('keeps saved %s after equipping a weapon', (resource, marked) => {
      saveResource(resource, 2);

      equipWeapon();

      expect(marked()).toBe(2);
    });

    describe('by a reload', () => {
      /** Removes the weapon, and leaves the reload that follows unanswered until the test settles it. */
      function startReload(): Subject<CharacterSheetResponse> {
        const reload$ = new Subject<CharacterSheetResponse>();
        mockService.getCharacterSheet.mockReturnValue(reload$);
        component.onRemoveInventoryItem({ type: 'weapon', inventoryEntryId: 100 });
        return reload$;
      }

      it('keeps a value that was saved during it', () => {
        const reload$ = startReload();
        saveResource('hope', 2);

        reload$.next(loadedSheet);

        expect(component.markedHope()).toBe(2);
      });

      it('keeps a value that was sent before it and accepted during it', () => {
        const save$ = holdNextUpdate();
        saveResource('hope', 2);
        const reload$ = startReload();
        save$.next(loadedSheet);

        reload$.next(loadedSheet);

        expect(component.markedHope()).toBe(2);
      });

      it('takes every other value from the server', () => {
        saveResource('hope', 2);
        const reload$ = startReload();
        saveResource('stress', 1);

        reload$.next({ ...loadedSheet, hopeMarked: 1 });

        expect([component.markedHope(), component.markedStress()]).toEqual([1, 1]);
      });
    });

    it('leaves hope out of the next stress save after equipping', () => {
      saveResource('hope', 2);
      equipWeapon();

      saveResource('stress', 1);

      expect(mockService.updateCharacterSheet).toHaveBeenLastCalledWith(1, { stressMarked: 1 });
    });

    it('keeps saved gold after equipping a weapon', () => {
      component.adjustGold(10);
      vi.advanceTimersByTime(800);

      equipWeapon();

      expect(component.currentGold()).toBe(60);
    });

    it('keeps a vaulted card in the vault after equipping a weapon', () => {
      component.onVaultCard(10);

      equipWeapon();

      expect(component.characterSheet()!.vaultDomainCards.map(c => c.id)).toEqual([12, 10]);
    });

    it('keeps a hope change that is still waiting to save when a weapon is equipped', () => {
      component.setResourceMarked('hope', 2);
      equipWeapon();

      vi.advanceTimersByTime(800);

      expect(mockService.updateCharacterSheet).toHaveBeenLastCalledWith(1, { hopeMarked: 2 });
    });

    it('keeps a hope that failed to save through a weapon equip', () => {
      saveResource('hope', 1);
      mockService.updateCharacterSheet.mockReturnValueOnce(throwError(() => new Error('fail')));
      saveResource('hope', 3);

      equipWeapon();

      expect(component.markedHope()).toBe(3);
    });

    it('keeps hope saved while an equip was in flight when that equip fails', () => {
      const equip$ = holdNextUpdate();
      equipWeapon();
      saveResource('hope', 2);

      equip$.error(new Error('fail'));

      expect(component.markedHope()).toBe(2);
    });

    it('keeps hope saved while a card swap was in flight when that swap fails', () => {
      const swap$ = holdNextUpdate();
      component.onVaultCard(10);
      saveResource('hope', 2);

      swap$.error(new Error('fail'));

      expect(component.markedHope()).toBe(2);
    });

    it('returns a card to where it was when its swap fails', () => {
      mockService.updateCharacterSheet.mockReturnValueOnce(throwError(() => new Error('fail')));

      component.onVaultCard(10);

      expect(component.characterSheet()!.equippedDomainCards.map(c => c.id)).toEqual([10, 11]);
      expect(TestBed.inject(UnsavedChanges).text()).toBe(`${loadedSheet.name} (Cards)`);
    });

    it('says that a card went back, until the player closes that or moves a card again', () => {
      const notice = () => {
        fixture.detectChanges();
        return fixture.nativeElement.querySelector('app-unsaved-edits app-save-problem') as HTMLElement | null;
      };
      const failSwap = () => {
        mockService.updateCharacterSheet.mockReturnValueOnce(throwError(() => new Error('fail')));
        component.onVaultCard(10);
      };
      failSwap();
      expect(notice()?.textContent).toContain('Not saved: Cards.');

      notice()!.querySelector('button')!.click();
      expect(notice()).toBeNull();

      failSwap();
      component.onVaultCard(10);
      expect(notice()).toBeNull();
      expect(component.characterSheet()!.equippedDomainCards.map(c => c.id)).toEqual([11]);
    });

    it('keeps hope saved while a wolf form toggle was in flight when that toggle fails', () => {
      const toggle$ = holdNextUpdate();
      component.onWolfFormToggle(true);
      saveResource('hope', 2);

      toggle$.error(new Error('fail'));
      equipWeapon();

      expect(component.markedHope()).toBe(2);
    });

    it('keeps focus saved while a stance change was in flight when that change fails', () => {
      createFocusSheet();
      const stance$ = holdNextUpdate();
      component.onClearMartialStance();
      component.setResourceMarked('focus', 1);
      vi.advanceTimersByTime(800);

      stance$.error(new Error('fail'));

      expect(component.markedFocus()).toBe(1);
    });

    function createFocusSheet(): void {
      TestBed.resetTestingModule();
      createComponent('1', of({ ...loadedSheet, focusMax: 3, focusMarked: 3, activeMartialStanceId: 7 }));
      fixture.detectChanges();
    }
  });

  describe('changes made while a save is in flight', () => {
    const untouchedSheet: CharacterSheetResponse = {
      ...mockResponse,
      gold: 0,
      focusMax: 3,
      focusMarked: 0,
      favor: 0,
      prayerDice: [{ value: 3, spent: false }, { value: 1, spent: false }],
    };

    beforeEach(() => {
      vi.useFakeTimers();
      createComponent('1', of(untouchedSheet));
      fixture.detectChanges();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function typeNotes(value: string): void {
      component.onNotesInput({ target: { value } } as unknown as Event);
    }

    /** Every debounced value as a number that loads as 0, with how to set it and read it back. */
    const savedValues: [string, (value: number) => void, () => number][] = [
      ['HP', v => component.setResourceMarked('hp', v), () => component.markedHp()],
      ['Armor', v => component.setResourceMarked('armor', v), () => component.markedArmor()],
      ['Hope', v => component.setResourceMarked('hope', v), () => component.markedHope()],
      ['Stress', v => component.setResourceMarked('stress', v), () => component.markedStress()],
      ['Focus', v => component.setResourceMarked('focus', v), () => component.markedFocus()],
      ['Favor', v => component.adjustFavor(v - component.currentFavor()), () => component.currentFavor()],
      ['gold', v => component.adjustGold(v - component.currentGold()), () => component.currentGold()],
      ['Prayer Dice', v => component.onTogglePrayerDie(v - 1), () => component.prayerDice().filter(d => d.spent).length],
      ['notes', v => typeNotes(`${v}`), () => Number(component.currentNotes())],
    ];

    /** Waits out the debounce and leaves the save it sends unanswered until the test settles it. */
    function sendSave(): { succeed: () => void; fail: () => void } {
      const response$ = new Subject<CharacterSheetResponse>();
      const notes = component.currentNotes();
      mockService.updateCharacterSheet.mockReturnValue(response$);
      mockService.updateCharacterSheetNotes.mockReturnValue(response$);
      vi.advanceTimersByTime(800);
      return {
        succeed: () => {
          response$.next({ ...untouchedSheet, notes });
          response$.complete();
        },
        fail: () => response$.error(new Error('fail')),
      };
    }

    it.each(savedValues)('keeps a second %s change when the first save succeeds', (_name, change, shown) => {
      change(1);
      const first = sendSave();
      change(2);

      first.succeed();

      expect(shown()).toBe(2);
    });

    it.each(savedValues)('keeps a second %s change when the first save fails', (_name, change, shown) => {
      change(1);
      const first = sendSave();
      change(2);

      first.fail();

      expect(shown()).toBe(2);
    });

    it.each(savedValues)('keeps %s on screen when the first save succeeds and the second fails', (_name, change, shown) => {
      change(1);
      const first = sendSave();
      change(2);
      first.succeed();

      sendSave().fail();

      expect(shown()).toBe(2);
    });

    it.each(savedValues)('says that %s is not saved, and saves it on "Try again"', (name, change, shown) => {
      const problem = () => {
        fixture.detectChanges();
        return fixture.nativeElement.querySelector('app-save-problem') as HTMLElement | null;
      };
      change(1);
      const first = sendSave();
      expect(problem()).toBeNull();
      first.fail();

      expect(problem()?.textContent?.toLowerCase()).toContain(`not saved: ${name.toLowerCase()}`);
      const calls = saveCount();
      problem()!.querySelector('button')!.click();
      expect(saveCount()).toBe(calls + 1);
      expect(shown()).toBe(1);
    });

    describe('that failed', () => {
      const failed = () => component.failedText();

      function failHp(value = 3): void {
        component.setResourceMarked('hp', value);
        sendSave().fail();
      }

      it('is sent together with the next change in its panel', () => {
        failHp();
        component.setResourceMarked('armor', 1);
        expect(failed()).toBe('HP');

        sendSave().succeed();

        expect(mockService.updateCharacterSheet).toHaveBeenLastCalledWith(1, { hitPointMarked: 3, armorMarked: 1 });
        expect(failed()).toBe('');
        expect(component.markedHp()).toBe(3);
      });

      it('sends notes typed while the save before them got no answer', () => {
        typeNotes('One.');
        sendSave();
        typeNotes('One. Two.');
        vi.advanceTimersByTime(800);
        expect(saveCount()).toBe(1);

        mockService.updateCharacterSheetNotes.mockReturnValue(of({ ...untouchedSheet, notes: 'One. Two.' }));
        vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

        expect(mockService.updateCharacterSheetNotes).toHaveBeenLastCalledWith(1, { notes: 'One. Two.' });
        expect(failed()).toBe('');
        expect(component.isSaving()).toBe(false);
      });

      it('is still there when the sheet is loaded again', () => {
        failHp();

        component['reloadSaved']().subscribe();

        expect(component.markedHp()).toBe(3);
        expect(failed()).toBe('HP');
      });

      it('is still there when gear was changed and the sheet can\'t be loaded again', () => {
        failHp();
        mockService.updateCharacterSheet.mockReturnValue(of(untouchedSheet));
        mockService.getCharacterSheet.mockReturnValue(throwError(() => new Error('503')));

        component.onRemoveInventoryItem({ type: 'weapon', inventoryEntryId: 1 });

        expect(component.error()).toBe(false);
        expect(component.saveNotice()).toContain('could not be loaded again');
        expect(component.markedHp()).toBe(3);
        expect(failed()).toBe('HP');

        mockService.getCharacterSheet.mockReturnValue(of(untouchedSheet));
        component.onRemoveInventoryItem({ type: 'weapon', inventoryEntryId: 1 });

        expect(component.saveNotice()).toBeNull();
      });

      it('is shown and sent again when an action that carried it fails', () => {
        component.setResourceMarked('focus', 3);
        sendSave().fail();
        const stance$ = new Subject<CharacterSheetResponse>();
        mockService.updateCharacterSheet.mockReturnValue(stance$);
        component.onActivateMartialStance(7);

        stance$.error(new Error('fail'));
        expect(component.markedFocus()).toBe(3);
        expect(component.saveNotice()).toContain('Not saved: Stance.');
        sendSave().succeed();

        expect(mockService.updateCharacterSheet).toHaveBeenLastCalledWith(1, { focusMarked: 3 });
        expect(failed()).toBe('');
      });

      it('stays when the session has ended', () => {
        failHp();
        // A new sheet object makes `isOwner` look at the user again.
        mockAuthService.user.mockReturnValue(null);
        component['savedSheet'].update(sheet => ({ ...sheet! }));

        component.retryFailedEdits();

        expect(saveCount()).toBe(1);
        expect(failed()).toBe('HP');
        expect(component.markedHp()).toBe(3);
      });

      it('is asked about before the player leaves, and stays on "Stay"', async () => {
        failHp();
        const answer = component.canLeave();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('app-confirm-dialog').textContent).toContain('will be lost: HP.');

        component.onLeavingAnswered(false);

        expect(await answer).toBe(false);
        expect(component.markedHp()).toBe(3);
        expect(failed()).toBe('HP');
      });

      it('is given up on "Leave", but nothing else is', async () => {
        failHp();
        const answer = component.canLeave();
        component.setResourceMarked('hope', 1);
        component.onLeavingAnswered(true);
        expect(await answer).toBe(true);

        mockService.updateCharacterSheet.mockReturnValue(of(untouchedSheet));
        fixture.destroy();

        expect(mockService.updateCharacterSheet).toHaveBeenLastCalledWith(1, { hopeMarked: 1 });
        expect(saveCount()).toBe(2);
        expect(component.unsavedText()).toBe('');
      });

      it('lets the player go once it is saved while they are asked', async () => {
        failHp();
        component.setResourceMarked('armor', 1);
        const answer = component.canLeave();
        sendSave().succeed();
        fixture.detectChanges();

        expect(await answer).toBe(true);
        expect(component.markedHp()).toBe(3);
      });

      it('answers "Stay" for a player who tries to leave again', async () => {
        failHp();
        const first = component.canLeave();
        void component.canLeave();

        expect(await first).toBe(false);
      });

      it('asks nothing once the player is signed out', () => {
        failHp();
        mockAuthService.user.mockReturnValue(null);

        expect(component.canLeave()).toBe(true);
        expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
      });

      it('is not waited for when the player signs out', () => {
        failHp();
        expect(component.isSaving()).toBe(false);
        expect(component.unsavedText()).toBe(`${mockResponse.name} (HP)`);
      });
    });

    describe('when the page is about to close', () => {
      const close = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

      it('asks about a change that is not saved yet, and sends it meanwhile', () => {
        component.setResourceMarked('hp', 2);
        mockService.updateCharacterSheet.mockReturnValue(new Subject<CharacterSheetResponse>());

        expect(close()).toBe(false);
        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { hitPointMarked: 2 });
      });

      it('asks about a change that failed', () => {
        typeNotes('hello');
        sendSave().fail();

        expect(close()).toBe(false);
      });

      it('does not ask when everything is saved', () => {
        component.setResourceMarked('hp', 2);
        sendSave().succeed();

        expect(close()).toBe(true);
      });

      it('sends a change as soon as the page is hidden', () => {
        component.setResourceMarked('hp', 2);

        document.dispatchEvent(new Event('visibilitychange'));

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { hitPointMarked: 2 });
      });
    });

    it('saves the newer notes, not the ones already sent', () => {
      typeNotes('first');
      const first = sendSave();
      typeNotes('first and second');
      first.succeed();

      sendSave();

      expect(mockService.updateCharacterSheetNotes).toHaveBeenLastCalledWith(1, { notes: 'first and second' });
    });

    it('does not report notes as saved while newer text is unsaved', () => {
      typeNotes('first');
      const first = sendSave();
      typeNotes('first and second');

      first.succeed();

      expect(component.notesSavedAt()).toBeNull();
    });

    it('waits for a slow save to finish before sending the next one', () => {
      component.setResourceMarked('hope', 1);
      sendSave();
      component.setResourceMarked('hope', 2);

      vi.advanceTimersByTime(800);

      expect(mockService.updateCharacterSheet).toHaveBeenCalledTimes(1);
    });

    it.each(['succeed', 'fail'] as const)('sends the waiting change once a slow save answers (%s)', answer => {
      component.setResourceMarked('hope', 1);
      const first = sendSave();
      component.setResourceMarked('hope', 2);
      vi.advanceTimersByTime(800);

      first[answer]();

      expect(mockService.updateCharacterSheet).toHaveBeenLastCalledWith(1, { hopeMarked: 2 });
    });

    function saveCount(): number {
      return mockService.updateCharacterSheet.mock.calls.length + mockService.updateCharacterSheetNotes.mock.calls.length;
    }

    it.each(savedValues)('sends a waiting %s change when the player leaves the sheet', (_name, change) => {
      change(1);

      fixture.destroy();

      expect(saveCount()).toBe(1);
    });

    it.each(savedValues)('sends a %s change queued behind a slow save after the player leaves', (_name, change) => {
      change(1);
      const first = sendSave();
      change(2);
      fixture.destroy();

      first.succeed();

      expect(saveCount()).toBe(2);
    });

    it('sends nothing on leaving when everything is saved', () => {
      component.setResourceMarked('hope', 1);
      sendSave().succeed();

      fixture.destroy();

      expect(saveCount()).toBe(1);
    });

    describe('when an action changes the same value', () => {
      let stance$: Subject<CharacterSheetResponse>;

      /** Marks 2 Focus, then changes stance (which spends 1) before that edit's save is due. */
      function changeStanceWithFocusWaiting(): void {
        component.setResourceMarked('focus', 2);
        vi.advanceTimersByTime(400);
        stance$ = new Subject<CharacterSheetResponse>();
        mockService.updateCharacterSheet.mockReturnValueOnce(stance$);
        component.onActivateMartialStance(7);
      }

      it('does not send the action\'s cost again in the delayed save', () => {
        changeStanceWithFocusWaiting();

        vi.advanceTimersByTime(800);

        expect(mockService.updateCharacterSheet.mock.calls).toEqual([[1, { activeMartialStanceId: 7, focusMarked: 1 }]]);
      });

      it('shows the waiting edit again when the action fails', () => {
        changeStanceWithFocusWaiting();

        stance$.error(new Error('fail'));

        expect(component.markedFocus()).toBe(2);
      });

      it('saves the waiting edit, without the cost, when the action fails', () => {
        changeStanceWithFocusWaiting();
        stance$.error(new Error('fail'));

        vi.advanceTimersByTime(800);

        expect(mockService.updateCharacterSheet).toHaveBeenLastCalledWith(1, { focusMarked: 2 });
      });

      it('keeps an edit made during the action when the action fails', () => {
        changeStanceWithFocusWaiting();
        component.setResourceMarked('focus', 3);

        stance$.error(new Error('fail'));

        expect(component.markedFocus()).toBe(3);
      });

      it('takes a stance back that gets no answer, says so, and lets the player try again', () => {
        component.setResourceMarked('focus', 2);
        sendSave().succeed();
        mockService.updateCharacterSheet.mockReturnValue(new Subject<CharacterSheetResponse>());
        component.onActivateMartialStance(7);
        expect(component.hfActionInFlight()).toBe(true);

        vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

        expect(component.activeMartialStanceId()).toBeNull();
        expect(component.markedFocus()).toBe(2);
        expect(component.saveNotice()).toContain('Not saved: Stance, Focus.');
        expect(component.hfActionInFlight()).toBe(false);
      });

      it('leaves an action\'s Hope cost out of a Stress save made during it', () => {
        mockService.updateCharacterSheet.mockReturnValueOnce(new Subject<CharacterSheetResponse>());
        component['save']({ hopeMarked: 1 }).subscribe();
        component.setResourceMarked('stress', 1);

        vi.advanceTimersByTime(800);

        expect(mockService.updateCharacterSheet).toHaveBeenLastCalledWith(1, { stressMarked: 1 });
      });
    });

    it('shows an equip that succeeds after a later inventory change failed', () => {
      TestBed.resetTestingModule();
      createComponent('1', of({
        ...untouchedSheet,
        inventoryWeapons: [
          { id: 100, weaponId: 100, equipped: false, weapon: { id: 100, name: 'Longsword', features: [] } },
          { id: 101, weaponId: 101, equipped: false, weapon: { id: 101, name: 'Shortbow', features: [] } },
        ],
      }));
      fixture.detectChanges();
      const equip$ = new Subject<CharacterSheetResponse>();
      const remove$ = new Subject<CharacterSheetResponse>();
      mockService.updateCharacterSheet.mockReturnValueOnce(equip$).mockReturnValueOnce(remove$);
      component.onEquipWeapon({ weaponId: 100, inventoryEntryId: 100, slot: 'primary' });
      component.onRemoveInventoryItem({ type: 'weapon', inventoryEntryId: 101 });
      remove$.error(new Error('fail'));

      equip$.next(untouchedSheet);

      expect(component.isWeaponEquipped(100)).toBe('primary');
    });

    it('shows the saved Focus when a stance change made during that save fails', () => {
      component.setResourceMarked('focus', 2);
      const focus = sendSave();
      const stance$ = new Subject<CharacterSheetResponse>();
      mockService.updateCharacterSheet.mockReturnValue(stance$);
      component.onActivateMartialStance(7);
      focus.succeed();

      stance$.error(new Error('fail'));

      expect(component.markedFocus()).toBe(2);
    });

    it('ignores a Focus save that is answered after a later stance change', () => {
      component.setResourceMarked('focus', 2);
      const focus = sendSave();
      mockService.updateCharacterSheet.mockReturnValue(of(untouchedSheet));
      component.onActivateMartialStance(7);

      focus.succeed();

      expect(component.markedFocus()).toBe(1);
    });
  });

  describe('weapon equip validation', () => {
    const oneHandedWeapon = (id: number, name: string) => ({
      id,
      name,
      trait: 'Strength',
      range: 'Melee',
      burden: 'ONE_HANDED',
      features: [],
    });

    const twoHandedWeapon = (id: number, name: string) => ({
      id,
      name,
      trait: 'Strength',
      range: 'Melee',
      burden: 'TWO_HANDED',
      features: [],
    });

    const sheetWithWeapons = (
      inventoryWeapons: NonNullable<CharacterSheetResponse['inventoryWeapons']>,
    ): CharacterSheetResponse => ({ ...mockResponse, inventoryWeapons });

    it('weaponConstraints reports empty when no weapons equipped', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            { id: 500, weaponId: 500, equipped: false, weapon: oneHandedWeapon(500, 'Dagger') },
          ]),
        ),
      );
      fixture.detectChanges();

      expect(component.weaponConstraints()).toEqual({
        primarySlotOccupied: false,
        secondarySlotOccupied: false,
        twoHandedEquipped: false,
      });
    });

    it('weaponConstraints reports primarySlotOccupied when a weapon is in PRIMARY', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 500,
              weaponId: 500,
              equipped: true,
              slot: 'PRIMARY',
              weapon: oneHandedWeapon(500, 'Longsword'),
            },
          ]),
        ),
      );
      fixture.detectChanges();

      const c = component.weaponConstraints();
      expect(c.primarySlotOccupied).toBe(true);
      expect(c.secondarySlotOccupied).toBe(false);
      expect(c.twoHandedEquipped).toBe(false);
    });

    it('weaponConstraints reports secondarySlotOccupied when a weapon is in SECONDARY', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 501,
              weaponId: 501,
              equipped: true,
              slot: 'SECONDARY',
              weapon: oneHandedWeapon(501, 'Dagger'),
            },
          ]),
        ),
      );
      fixture.detectChanges();

      const c = component.weaponConstraints();
      expect(c.primarySlotOccupied).toBe(false);
      expect(c.secondarySlotOccupied).toBe(true);
      expect(c.twoHandedEquipped).toBe(false);
    });

    it('weaponConstraints reports twoHandedEquipped when a TWO_HANDED weapon is equipped', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 502,
              weaponId: 502,
              equipped: true,
              slot: 'PRIMARY',
              weapon: twoHandedWeapon(502, 'Greataxe'),
            },
          ]),
        ),
      );
      fixture.detectChanges();

      const c = component.weaponConstraints();
      expect(c.primarySlotOccupied).toBe(true);
      expect(c.secondarySlotOccupied).toBe(false);
      expect(c.twoHandedEquipped).toBe(true);
    });

    it('weaponConstraints reports both slots and two-handed flags correctly when both slots full', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 503,
              weaponId: 503,
              equipped: true,
              slot: 'PRIMARY',
              weapon: oneHandedWeapon(503, 'Longsword'),
            },
            {
              id: 504,
              weaponId: 504,
              equipped: true,
              slot: 'SECONDARY',
              weapon: twoHandedWeapon(504, 'Greatbow'),
            },
          ]),
        ),
      );
      fixture.detectChanges();

      const c = component.weaponConstraints();
      expect(c.primarySlotOccupied).toBe(true);
      expect(c.secondarySlotOccupied).toBe(true);
      expect(c.twoHandedEquipped).toBe(true);
    });

    it('rejects equipping a second primary weapon with rule 1 message', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 600,
              weaponId: 600,
              equipped: true,
              slot: 'PRIMARY',
              weapon: oneHandedWeapon(600, 'Longsword'),
            },
            {
              id: 601,
              weaponId: 601,
              equipped: false,
              weapon: oneHandedWeapon(601, 'Mace'),
            },
          ]),
        ),
      );
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockClear();

      component.onEquipWeapon({ weaponId: 601, inventoryEntryId: 601, slot: 'primary' });

      expect(component.inventoryError()).toBe(
        'Unequip your current primary weapon before equipping a new one.',
      );
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('rejects equipping a second secondary weapon with rule 2 message', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 610,
              weaponId: 610,
              equipped: true,
              slot: 'SECONDARY',
              weapon: oneHandedWeapon(610, 'Dagger'),
            },
            {
              id: 611,
              weaponId: 611,
              equipped: false,
              weapon: oneHandedWeapon(611, 'Shortsword'),
            },
          ]),
        ),
      );
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockClear();

      component.onEquipWeapon({ weaponId: 611, inventoryEntryId: 611, slot: 'secondary' });

      expect(component.inventoryError()).toBe(
        'Unequip your current secondary weapon before equipping a new one.',
      );
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('rejects equipping a two-handed weapon when primary is occupied with rule 3a message', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 620,
              weaponId: 620,
              equipped: true,
              slot: 'PRIMARY',
              weapon: oneHandedWeapon(620, 'Longsword'),
            },
            {
              id: 621,
              weaponId: 621,
              equipped: false,
              weapon: twoHandedWeapon(621, 'Greataxe'),
            },
          ]),
        ),
      );
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockClear();

      component.onEquipWeapon({ weaponId: 621, inventoryEntryId: 621, slot: 'primary' });

      expect(component.inventoryError()).toBe(
        'Two-handed weapons need both slots free. Unequip your other weapon first.',
      );
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('rejects equipping a two-handed weapon when secondary is occupied with rule 3a message', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 630,
              weaponId: 630,
              equipped: true,
              slot: 'SECONDARY',
              weapon: oneHandedWeapon(630, 'Dagger'),
            },
            {
              id: 631,
              weaponId: 631,
              equipped: false,
              weapon: twoHandedWeapon(631, 'Greataxe'),
            },
          ]),
        ),
      );
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockClear();

      component.onEquipWeapon({ weaponId: 631, inventoryEntryId: 631, slot: 'primary' });

      expect(component.inventoryError()).toBe(
        'Two-handed weapons need both slots free. Unequip your other weapon first.',
      );
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('rejects equipping a two-handed weapon to secondary slot with rule 3a message', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 640,
              weaponId: 640,
              equipped: false,
              weapon: twoHandedWeapon(640, 'Greatbow'),
            },
          ]),
        ),
      );
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockClear();

      component.onEquipWeapon({ weaponId: 640, inventoryEntryId: 640, slot: 'secondary' });

      expect(component.inventoryError()).toBe(
        'Two-handed weapons need both slots free. Unequip your other weapon first.',
      );
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('rejects equipping a one-handed weapon when a two-handed is already equipped with rule 3b message', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 650,
              weaponId: 650,
              equipped: true,
              slot: 'PRIMARY',
              weapon: twoHandedWeapon(650, 'Greataxe'),
            },
            {
              id: 651,
              weaponId: 651,
              equipped: false,
              weapon: oneHandedWeapon(651, 'Dagger'),
            },
          ]),
        ),
      );
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockClear();

      component.onEquipWeapon({ weaponId: 651, inventoryEntryId: 651, slot: 'primary' });

      expect(component.inventoryError()).toBe(
        'A two-handed weapon is already equipped. Unequip it before equipping another weapon.',
      );
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('rejects equipping a one-handed weapon to secondary when a two-handed is already equipped with rule 3b message', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 660,
              weaponId: 660,
              equipped: true,
              slot: 'PRIMARY',
              weapon: twoHandedWeapon(660, 'Greataxe'),
            },
            {
              id: 661,
              weaponId: 661,
              equipped: false,
              weapon: oneHandedWeapon(661, 'Dagger'),
            },
          ]),
        ),
      );
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockClear();

      component.onEquipWeapon({ weaponId: 661, inventoryEntryId: 661, slot: 'secondary' });

      expect(component.inventoryError()).toBe(
        'A two-handed weapon is already equipped. Unequip it before equipping another weapon.',
      );
      expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    it('allows equipping a one-handed primary weapon to an empty slot', () => {
      createComponent(
        '1',
        of(
          sheetWithWeapons([
            {
              id: 700,
              weaponId: 700,
              equipped: false,
              weapon: oneHandedWeapon(700, 'Longsword'),
            },
          ]),
        ),
      );
      fixture.detectChanges();
      mockService.updateCharacterSheet.mockClear();
      mockService.updateCharacterSheet.mockReturnValue(of(mockResponse));

      component.onEquipWeapon({ weaponId: 700, inventoryEntryId: 700, slot: 'primary' });

      expect(component.inventoryError()).toBeNull();
      expect(mockService.updateCharacterSheet).toHaveBeenCalledTimes(1);
    });
  });

  describe('notes', () => {
    describe('access gating', () => {
      // `canAccessNotes()` is driven entirely by whether the backend included `notes` on the
      // response -- not by role or ownership. The backend now sends `notes` (as `''` when
      // genuinely empty) only to an authorized viewer and omits the field entirely otherwise, so
      // presence is authoritative; these tests exercise all three states plus the explicit
      // "role/ownership doesn't matter" guard against re-introducing the old client-side guess.

      it('canAccessNotes() returns true when the backend sends notes with content', () => {
        createComponent('1', of({ ...mockResponse, notes: 'Some backstory' }));
        fixture.detectChanges();

        expect(component.canAccessNotes()).toBe(true);
      });

      it('canAccessNotes() returns true when the backend sends an empty string (authorized, nothing written yet)', () => {
        createComponent('1', of({ ...mockResponse, notes: '' }));
        fixture.detectChanges();

        expect(component.canAccessNotes()).toBe(true);
      });

      it('canAccessNotes() returns false when the backend omits notes entirely', () => {
        createComponent('1', of(sheetWithoutNotes()));
        fixture.detectChanges();

        expect(component.canAccessNotes()).toBe(false);
      });

      it('does not fall back to an owner or role check when notes is omitted', () => {
        // Guards against re-introducing the removed client-side guess: this user IS the sheet
        // owner (mockAuthService id 1 === mockResponse ownerId 1) and even a MODERATOR+ role
        // used to unlock notes under the old rule -- neither matters now. Only presence does.
        createComponent('1', of(sheetWithoutNotes()));
        mockAuthService.user.mockReturnValue({ id: 1, username: 'test', email: 'test@test.com', role: 'MODERATOR', createdAt: '', lastModifiedAt: '' });
        fixture.detectChanges();

        expect(component.canAccessNotes()).toBe(false);
      });

      it('notes-section is absent from DOM -- no heading, no placeholder -- when notes is omitted', () => {
        createComponent('1', of(sheetWithoutNotes()));
        fixture.detectChanges();

        const compiled = fixture.nativeElement as HTMLElement;
        expect(compiled.querySelector('.notes-section')).toBeNull();
        expect(compiled.textContent).not.toContain('Notes');
      });

      it('notes-section is present in DOM, with an empty editor, when the backend sends an empty string', () => {
        createComponent('1', of({ ...mockResponse, notes: '' }));
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('.notes-section')).not.toBeNull();
        expect(component.currentNotes()).toBe('');
      });
    });

    describe('expand/collapse', () => {
      it('notesExpanded() defaults to false', () => {
        createComponent('1');
        fixture.detectChanges();

        expect(component.notesExpanded()).toBe(false);
      });

      it('notes-textarea is absent before toggling', () => {
        createComponent('1');
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('.notes-textarea')).toBeNull();
      });

      it('toggleNotesExpanded() flips notesExpanded to true then back to false', () => {
        createComponent('1');
        fixture.detectChanges();

        component.toggleNotesExpanded();
        expect(component.notesExpanded()).toBe(true);

        component.toggleNotesExpanded();
        expect(component.notesExpanded()).toBe(false);
      });

      it('notes-textarea appears in DOM after expanding', () => {
        createComponent('1');
        fixture.detectChanges();

        component.toggleNotesExpanded();
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('.notes-textarea')).not.toBeNull();
      });
    });

    describe('debounced save', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('fires updateCharacterSheetNotes after 800ms debounce', () => {
        const saveResponse$ = new Subject<CharacterSheetResponse>();
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(saveResponse$.asObservable());
        fixture.detectChanges();

        component.onNotesInput({ target: { value: 'hello' } } as unknown as Event);
        expect(mockService.updateCharacterSheetNotes).not.toHaveBeenCalled();

        vi.advanceTimersByTime(800);
        expect(mockService.updateCharacterSheetNotes).toHaveBeenCalledWith(1, { notes: 'hello' });
      });

      it('does not fire updateCharacterSheetNotes before 800ms elapses', () => {
        createComponent('1');
        fixture.detectChanges();

        component.onNotesInput({ target: { value: 'hello' } } as unknown as Event);
        vi.advanceTimersByTime(799);

        expect(mockService.updateCharacterSheetNotes).not.toHaveBeenCalled();
      });

      it('rapid typing within debounce window fires only one request with the latest value', () => {
        const saveResponse$ = new Subject<CharacterSheetResponse>();
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(saveResponse$.asObservable());
        fixture.detectChanges();

        component.onNotesInput({ target: { value: 'first' } } as unknown as Event);
        component.onNotesInput({ target: { value: 'second' } } as unknown as Event);
        component.onNotesInput({ target: { value: 'third' } } as unknown as Event);

        vi.advanceTimersByTime(800);

        expect(mockService.updateCharacterSheetNotes).toHaveBeenCalledTimes(1);
        expect(mockService.updateCharacterSheetNotes).toHaveBeenCalledWith(1, { notes: 'third' });
      });

      it('successful response with a sanitized value updates characterSheet().notes to server value', () => {
        const sanitizedResponse = { ...mockResponse, notes: 'SANITIZED' };
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(of(sanitizedResponse));
        fixture.detectChanges();

        component.onNotesInput({ target: { value: 'typed text' } } as unknown as Event);
        vi.advanceTimersByTime(800);

        expect(component.characterSheet()?.notes).toBe('SANITIZED');
      });

      it('keeps the text after a network failure and clears the saving state', () => {
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(throwError(() => new Error('fail')));
        fixture.detectChanges();

        component.onNotesInput({ target: { value: 'attempted text' } } as unknown as Event);
        vi.advanceTimersByTime(800);

        expect(component.isSavingNotes()).toBe(false);
        expect(component.notesSavedAt()).toBeNull();
        expect(component.currentNotes()).toBe('attempted text');
      });
    });

    describe('char counter classes', () => {
      it('applies neither is-warning nor is-danger for text shorter than 9500 chars', () => {
        createComponent('1');
        fixture.detectChanges();
        component.toggleNotesExpanded();
        component.onNotesInput({ target: { value: 'x'.repeat(100) } } as unknown as Event);
        fixture.detectChanges();

        const countEl = fixture.nativeElement.querySelector('.notes-count') as HTMLElement;
        expect(countEl.classList.contains('is-warning')).toBe(false);
        expect(countEl.classList.contains('is-danger')).toBe(false);
      });

      it('applies is-warning but not is-danger for text length between 9500 and 9899', () => {
        createComponent('1');
        fixture.detectChanges();
        component.toggleNotesExpanded();
        component.onNotesInput({ target: { value: 'x'.repeat(9500) } } as unknown as Event);
        fixture.detectChanges();

        const countEl = fixture.nativeElement.querySelector('.notes-count') as HTMLElement;
        expect(countEl.classList.contains('is-warning')).toBe(true);
        expect(countEl.classList.contains('is-danger')).toBe(false);
      });

      it('applies both is-warning and is-danger for text length >= 9900', () => {
        createComponent('1');
        fixture.detectChanges();
        component.toggleNotesExpanded();
        component.onNotesInput({ target: { value: 'x'.repeat(9900) } } as unknown as Event);
        fixture.detectChanges();

        const countEl = fixture.nativeElement.querySelector('.notes-count') as HTMLElement;
        expect(countEl.classList.contains('is-warning')).toBe(true);
        expect(countEl.classList.contains('is-danger')).toBe(true);
      });
    });

    describe('hard cap', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('truncates input longer than 10000 chars to exactly 10000 before saving', () => {
        const saveResponse$ = new Subject<CharacterSheetResponse>();
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(saveResponse$.asObservable());
        fixture.detectChanges();

        component.onNotesInput({ target: { value: 'x'.repeat(12000) } } as unknown as Event);
        vi.advanceTimersByTime(800);

        expect(mockService.updateCharacterSheetNotes).toHaveBeenCalledTimes(1);
        const calledNotes = mockService.updateCharacterSheetNotes.mock.calls[0][1].notes as string;
        expect(calledNotes.length).toBe(10000);
      });
    });

    describe('saved indicator lifecycle', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('notesSavedAt() is null on initial cold load and DOM has no .notes-status', () => {
        createComponent('1');
        fixture.detectChanges();
        component.toggleNotesExpanded();
        fixture.detectChanges();

        expect(component.notesSavedAt()).toBeNull();
        expect(fixture.nativeElement.querySelector('.notes-status')).toBeNull();
      });

      it('isSavingNotes() is true while in-flight and spinner renders, no .notes-status', () => {
        const saveResponse$ = new Subject<CharacterSheetResponse>();
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(saveResponse$.asObservable());
        fixture.detectChanges();
        component.toggleNotesExpanded();

        component.onNotesInput({ target: { value: 'hello' } } as unknown as Event);
        vi.advanceTimersByTime(800);
        fixture.detectChanges();

        expect(component.isSavingNotes()).toBe(true);
        expect(component.notesSavedAt()).toBeNull();
        expect(fixture.nativeElement.querySelector('app-saving-spinner')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('.notes-status')).toBeNull();
      });

      it('after save success isSavingNotes is false, notesSavedAt is set, and .notes-status renders with Saved text', () => {
        const saveResponse$ = new Subject<CharacterSheetResponse>();
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(saveResponse$.asObservable());
        fixture.detectChanges();
        component.toggleNotesExpanded();

        component.onNotesInput({ target: { value: 'hello' } } as unknown as Event);
        vi.advanceTimersByTime(800);

        saveResponse$.next(mockResponse);
        saveResponse$.complete();
        fixture.detectChanges();

        expect(component.isSavingNotes()).toBe(false);
        expect(component.notesSavedAt()).not.toBeNull();
        const statusEl = fixture.nativeElement.querySelector('.notes-status') as HTMLElement;
        expect(statusEl).not.toBeNull();
        expect(statusEl.textContent).toContain('Saved');
      });

      it('typing after a successful save immediately clears notesSavedAt', () => {
        const saveResponse$ = new Subject<CharacterSheetResponse>();
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(saveResponse$.asObservable());
        fixture.detectChanges();

        component.onNotesInput({ target: { value: 'hello' } } as unknown as Event);
        vi.advanceTimersByTime(800);
        saveResponse$.next(mockResponse);
        saveResponse$.complete();

        expect(component.notesSavedAt()).not.toBeNull();

        component.onNotesInput({ target: { value: 'hello!' } } as unknown as Event);

        expect(component.notesSavedAt()).toBeNull();
      });

      it('after save failure isSavingNotes is false, notesSavedAt is null, no spinner, no .notes-status', () => {
        createComponent('1');
        mockService.updateCharacterSheetNotes.mockReturnValue(throwError(() => new Error('fail')));
        fixture.detectChanges();
        component.toggleNotesExpanded();

        component.onNotesInput({ target: { value: 'hello' } } as unknown as Event);
        vi.advanceTimersByTime(800);
        fixture.detectChanges();

        expect(component.isSavingNotes()).toBe(false);
        expect(component.notesSavedAt()).toBeNull();
        expect(fixture.nativeElement.querySelector('app-saving-spinner')).toBeNull();
        expect(fixture.nativeElement.querySelector('.notes-status')).toBeNull();
      });
    });
  });

  /**
   * Rest is a beta-only feature. The two share this class, so the only thing stopping the control
   * appearing on classic is that classic's template never mounts it -- worth a tripwire, since a
   * stray copy of the header block into `character-sheet.html` would otherwise ship silently.
   */
  it('does not render the beta rest control', () => {
    createComponent('1');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-rest-control')).toBeNull();
  });

  describe('beastform section gating', () => {
    function druidClass(id = 3): ClassCardResponse {
      return {
        id,
        name: 'Druid',
        classFeatures: [{ id: 1, name: 'Beastform', description: 'Transform.' }],
      };
    }

    function wizardClass(id = 1): ClassCardResponse {
      return {
        id,
        name: 'Wizard',
        classFeatures: [{ id: 2, name: 'Prestidigitation', description: 'Minor magic.' }],
      };
    }

    function createWithClasses(classes: ClassCardResponse[] | undefined, level = 5) {
      createComponent('1', of({ ...mockResponse, level, classes }));
      fixture.detectChanges();
    }

    it('hides the section when no class has the Beastform feature', () => {
      createWithClasses([wizardClass()]);

      expect(component.showBeastforms()).toBe(false);
      expect(fixture.nativeElement.querySelector('app-beastform-section')).toBeNull();
    });

    it('hides the section when the response carries no classes array', () => {
      createWithClasses(undefined);

      expect(component.showBeastforms()).toBe(false);
      expect(fixture.nativeElement.querySelector('app-beastform-section')).toBeNull();
    });

    it('shows the section for a single-class Druid', () => {
      createWithClasses([druidClass()]);

      expect(component.showBeastforms()).toBe(true);
      expect(fixture.nativeElement.querySelector('app-beastform-section')).not.toBeNull();
    });

    it('shows the section for a multiclass character where Druid is not first', () => {
      createWithClasses([wizardClass(1), druidClass(3)]);

      expect(component.showBeastforms()).toBe(true);
      expect(fixture.nativeElement.querySelector('app-beastform-section')).not.toBeNull();
    });

    it('passes the full character level to the child, so multiclass gets the level-7 tier', () => {
      createWithClasses([wizardClass(1), druidClass(3)], 7);

      const child = fixture.debugElement.query(By.directive(BeastformSection));
      expect(child.componentInstance.characterLevel()).toBe(7);
      expect(child.componentInstance.tier()).toBe(3);
    });
  });

  describe('Hope & Fear resources', () => {
    function martialArtistSubclass(): SubclassCardResponse {
      return {
        id: 10,
        name: 'Martial Artist',
        features: [{ id: 1, name: 'Stance Fighter', description: 'Choose a stance.' }],
      };
    }

    function warlockClass(): ClassCardResponse {
      return {
        id: 20,
        name: 'Warlock',
        classFeatures: [{ id: 2, name: "Patron's Pact", description: 'A bargain.' }],
      };
    }

    function brawlerClass(): ClassCardResponse {
      return {
        id: 30,
        name: 'Brawler',
        classFeatures: [{ id: 3, name: 'Combo Strike', description: 'Chain hits.' }],
      };
    }

    function buildStance(id: number, name: string, tier: number): MartialStanceResponse {
      return { id, name, tier, expansionId: 2, description: 'Effect.', createdAt: '', lastModifiedAt: '' };
    }

    function buildTransformationCard(name: string): TransformationCardResponse {
      return {
        id: 5,
        name,
        expansionId: 2,
        features: [{ id: 1, name: 'Feature One' }, { id: 2, name: 'Feature Two' }],
        questions: [{ id: 1, questionText: 'Q1' }],
        createdAt: '',
        lastModifiedAt: '',
      };
    }

    describe('gating', () => {
      it('hides the Focus panel and stance panel without Stance Fighter', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [] }));
        fixture.detectChanges();

        expect(component.showMartialStances()).toBe(false);
        expect(fixture.nativeElement.querySelector('app-martial-stance-panel')).toBeNull();
      });

      it('shows the stance panel when Stance Fighter is present', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [martialArtistSubclass()] }));
        fixture.detectChanges();

        expect(component.showMartialStances()).toBe(true);
        expect(fixture.nativeElement.querySelector('app-martial-stance-panel')).not.toBeNull();
      });

      it('shows Favor and Patron Die for a Warlock', () => {
        createComponent('1', of({ ...mockResponse, classes: [warlockClass()] }));
        fixture.detectChanges();

        expect(component.showWarlockResources()).toBe(true);
        expect(fixture.nativeElement.textContent).toContain('Patron');
      });

      it('shows Combo Die for a Brawler', () => {
        createComponent('1', of({ ...mockResponse, classes: [brawlerClass()] }));
        fixture.detectChanges();

        expect(component.showBrawlerResources()).toBe(true);
        expect(fixture.nativeElement.textContent).toContain('Combo');
      });

      it('defaults Combo Die display to D4 when unset', () => {
        createComponent('1', of({ ...mockResponse, classes: [brawlerClass()] }));
        fixture.detectChanges();

        expect(component.comboDie()).toBe('D4');
      });

      it('computes Patron Die as d6 below level 5', () => {
        createComponent('1', of({ ...mockResponse, classes: [warlockClass()], level: 4 }));
        fixture.detectChanges();
        expect(component.patronDie()).toBe('D6');
      });

      it('computes Patron Die as d8 at level 5+', () => {
        createComponent('1', of({ ...mockResponse, classes: [warlockClass()], level: 5 }));
        fixture.detectChanges();
        expect(component.patronDie()).toBe('D8');
      });

      it('renders the transformation panel when the GM has enabled transformations', () => {
        createComponent('1', of({ ...mockResponse, transformationEnabled: true, transformationCardId: undefined, transformationCard: undefined }));
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('app-transformation-panel')).not.toBeNull();
      });

      it('hides the transformation panel from the owner when transformations are not enabled', () => {
        createComponent('1', of({ ...mockResponse, transformationEnabled: false }));
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('app-transformation-panel')).toBeNull();
      });

      it('hides the transformation panel when the flag is absent from the response', () => {
        createComponent('1', of({ ...mockResponse, transformationEnabled: undefined as unknown as boolean }));
        fixture.detectChanges();

        expect(component.transformationEnabled()).toBe(false);
      });

      it('fetches the full transformation card catalog when a card is attached', () => {
        createComponent('1', of({
          ...mockResponse,
          transformationCardId: 5,
          transformationCard: { id: 5, name: 'Vampire', expansionId: 2, createdAt: '', lastModifiedAt: '' },
        }));
        mockTransformationCardService.getAllTransformationCards.mockReturnValue(of([buildTransformationCard('Vampire')]));
        fixture.detectChanges();

        expect(mockTransformationCardService.getAllTransformationCards).toHaveBeenCalled();
        expect(component.transformationCard()?.features?.length).toBe(2);
        expect(fixture.nativeElement.querySelector('app-transformation-panel')).not.toBeNull();
      });
    });

    describe('debounced Focus and Favor saving', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('setResourceMarked for focus triggers a save with focusMarked', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [martialArtistSubclass()], focusMax: 6, focusMarked: 0 }));
        fixture.detectChanges();

        component.setResourceMarked('focus', 3);
        vi.advanceTimersByTime(800);

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { focusMarked: 3 });
      });

      it('adjustFavor triggers a save with the new Favor total', () => {
        createComponent('1', of({ ...mockResponse, classes: [warlockClass()], favor: 3 }));
        fixture.detectChanges();

        component.adjustFavor(2);
        vi.advanceTimersByTime(800);

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { favor: 5 });
      });
    });

    describe('refreshFocus', () => {
      it('sets Focus to the highest rolled die, clamped to focusMax', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [martialArtistSubclass()], focusMax: 6, focusMarked: 0, instinctModifier: 3 }));
        fixture.detectChanges();
        diceRollSpy.mockReturnValue({
          id: '1', timestamp: 0, duality: null, total: 10,
          diceResults: [{ type: 'd6', value: 2 }, { type: 'd6', value: 5 }, { type: 'd6', value: 3 }],
        });

        component.refreshFocus();

        expect(diceRollSpy).toHaveBeenCalledWith({ dice: [{ type: 'd6', count: 3 }], includeDuality: false });
        expect(component.markedFocus()).toBe(5);
        expect(component.lastFocusRoll()).toBe(5);
      });

      it('clamps the roll result to focusMax', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [martialArtistSubclass()], focusMax: 2, focusMarked: 0, instinctModifier: 1 }));
        fixture.detectChanges();
        diceRollSpy.mockReturnValue({
          id: '1', timestamp: 0, duality: null, total: 6,
          diceResults: [{ type: 'd6', value: 6 }],
        });

        component.refreshFocus();

        expect(component.markedFocus()).toBe(2);
      });

      it('does nothing for a non-owner', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [martialArtistSubclass()] }));
        mockAuthService.user.mockReturnValue({ id: 999, username: 'other', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
        fixture.detectChanges();

        component.refreshFocus();

        expect(diceRollSpy).not.toHaveBeenCalled();
      });
    });

    describe('Prayer Dice', () => {
      function seraphClass(): ClassCardResponse {
        return {
          id: 40,
          name: 'Seraph',
          classFeatures: [{ id: 4, name: 'Prayer Dice', description: 'Roll d4s each session.' }],
        };
      }

      function divineWielderSubclass(features: string[]): SubclassCardResponse {
        return {
          id: 41,
          name: 'Divine Wielder',
          spellcastingTrait: { trait: 'STRENGTH', description: '', examples: '' },
          features: features.map((name, index) => ({ id: index + 1, name, description: '' })),
        };
      }

      /** A Seraph whose Spellcast trait (Strength) is +2, so a roll places two dice. */
      function seraphSheet(overrides: Partial<CharacterSheetResponse> = {}) {
        return {
          ...mockResponse,
          classes: [seraphClass()],
          subclassCards: [divineWielderSubclass(['Spirit Weapon'])],
          strengthModifier: 2,
          ...overrides,
        };
      }

      function rollFaces(values: number[]) {
        diceRollSpy.mockReturnValue({
          id: '1', timestamp: 0, duality: null, total: 0,
          diceResults: values.map(value => ({ type: 'd4', value })),
        });
      }

      it('hides the panel for a character without the Prayer Dice feature', () => {
        createComponent('1', of({ ...mockResponse, classes: [] }));
        fixture.detectChanges();

        expect(component.showPrayerDice()).toBe(false);
        expect(fixture.nativeElement.querySelector('app-prayer-dice-tracker')).toBeNull();
      });

      it('shows the panel for a Seraph', () => {
        createComponent('1', of(seraphSheet()));
        fixture.detectChanges();

        expect(component.showPrayerDice()).toBe(true);
        expect(fixture.nativeElement.querySelector('app-prayer-dice-tracker')).not.toBeNull();
      });

      it('resolves the Spellcast trait that sets the dice count', () => {
        createComponent('1', of(seraphSheet()));
        fixture.detectChanges();

        expect(component.prayerDiceSpellcastTrait()).toEqual({ name: 'STRENGTH', value: 2 });
      });

      it('rolls one d4 per point of the Spellcast trait', () => {
        createComponent('1', of(seraphSheet()));
        fixture.detectChanges();
        rollFaces([3, 1]);

        component.onRollPrayerDice();

        expect(diceRollSpy).toHaveBeenCalledWith({ dice: [{ type: 'd4', count: 2 }], includeDuality: false });
      });

      it('places the rolled dice unspent', () => {
        createComponent('1', of(seraphSheet()));
        fixture.detectChanges();
        rollFaces([3, 1]);

        component.onRollPrayerDice();

        expect(component.prayerDice()).toEqual([
          { value: 3, spent: false },
          { value: 1, spent: false },
        ]);
      });

      it('rolls an extra die and drops the lowest for a Divine Wielder with Devout', () => {
        createComponent('1', of(seraphSheet({
          subclassCards: [divineWielderSubclass(['Devout'])],
        })));
        fixture.detectChanges();
        rollFaces([4, 1, 3]);

        component.onRollPrayerDice();

        expect(diceRollSpy).toHaveBeenCalledWith({ dice: [{ type: 'd4', count: 3 }], includeDuality: false });
        expect(component.prayerDice()).toEqual([
          { value: 4, spent: false },
          { value: 3, spent: false },
        ]);
      });

      it('reports the die Devout dropped', () => {
        createComponent('1', of(seraphSheet({
          subclassCards: [divineWielderSubclass(['Devout'])],
        })));
        fixture.detectChanges();
        rollFaces([4, 1, 3]);

        component.onRollPrayerDice();

        expect(component.lastPrayerDiceRoll()).toEqual({ rolledCount: 3, dropped: 1 });
      });

      it('skips the extra die when Devout is toggled off', () => {
        createComponent('1', of(seraphSheet({
          subclassCards: [divineWielderSubclass(['Devout'])],
        })));
        fixture.detectChanges();
        component.setUseDevout(false);
        rollFaces([4, 1]);

        component.onRollPrayerDice();

        expect(diceRollSpy).toHaveBeenCalledWith({ dice: [{ type: 'd4', count: 2 }], includeDuality: false });
      });

      it('rolls nothing when the Spellcast trait is zero', () => {
        createComponent('1', of(seraphSheet({ strengthModifier: 0 })));
        fixture.detectChanges();

        component.onRollPrayerDice();

        expect(diceRollSpy).not.toHaveBeenCalled();
        expect(component.prayerDice()).toEqual([]);
      });

      it('does nothing for a non-owner', () => {
        createComponent('1', of(seraphSheet()));
        mockAuthService.user.mockReturnValue({ id: 999, username: 'other', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
        fixture.detectChanges();

        component.onRollPrayerDice();

        expect(diceRollSpy).not.toHaveBeenCalled();
      });

      it('marks a die spent', () => {
        createComponent('1', of(seraphSheet({
          prayerDice: [{ value: 3, spent: false }, { value: 1, spent: false }],
        })));
        fixture.detectChanges();

        component.onTogglePrayerDie(1);

        expect(component.prayerDice()).toEqual([
          { value: 3, spent: false },
          { value: 1, spent: true },
        ]);
      });

      it('puts a mistakenly spent die back', () => {
        createComponent('1', of(seraphSheet({
          prayerDice: [{ value: 3, spent: true }],
        })));
        fixture.detectChanges();

        component.onTogglePrayerDie(0);

        expect(component.prayerDice()).toEqual([{ value: 3, spent: false }]);
      });

      it('clears the roll report when a die is spent, so it is not re-announced', () => {
        createComponent('1', of(seraphSheet()));
        fixture.detectChanges();
        rollFaces([3, 1]);
        component.onRollPrayerDice();

        component.onTogglePrayerDie(0);

        expect(component.lastPrayerDiceRoll()).toBeNull();
      });

      it('reads dice straight from the response before any local change', () => {
        createComponent('1', of(seraphSheet({
          prayerDice: [{ value: 2, spent: true }],
        })));
        fixture.detectChanges();

        expect(component.prayerDice()).toEqual([{ value: 2, spent: true }]);
      });

      describe('debounced saving', () => {
        beforeEach(() => {
          vi.useFakeTimers();
        });

        afterEach(() => {
          vi.useRealTimers();
        });

        it('saves the whole set after a roll', () => {
          createComponent('1', of(seraphSheet()));
          fixture.detectChanges();
          rollFaces([3, 1]);

          component.onRollPrayerDice();
          vi.advanceTimersByTime(800);

          expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
            prayerDice: [{ value: 3, spent: false }, { value: 1, spent: false }],
          });
        });

        it('saves the whole set after spending a die', () => {
          createComponent('1', of(seraphSheet({
            prayerDice: [{ value: 3, spent: false }],
          })));
          fixture.detectChanges();

          component.onTogglePrayerDie(0);
          vi.advanceTimersByTime(800);

          expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, {
            prayerDice: [{ value: 3, spent: true }],
          });
        });

        it('keeps the dice when the save fails', () => {
          createComponent('1', of(seraphSheet({
            prayerDice: [{ value: 3, spent: false }],
          })));
          fixture.detectChanges();
          mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));

          component.onTogglePrayerDie(0);
          vi.advanceTimersByTime(800);

          expect(component.prayerDice()).toEqual([{ value: 3, spent: true }]);
        });

        it('keeps the caption of a roll that could not be saved, because the dice stay', () => {
          createComponent('1', of(seraphSheet()));
          fixture.detectChanges();
          rollFaces([3, 1]);
          mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));

          component.onRollPrayerDice();
          vi.advanceTimersByTime(800);

          expect(component.lastPrayerDiceRoll()).not.toBeNull();
        });

        it('keeps the caption of a newer roll when an earlier save fails', () => {
          createComponent('1', of(seraphSheet()));
          fixture.detectChanges();
          rollFaces([3, 1]);
          const save$ = new Subject<CharacterSheetResponse>();
          mockService.updateCharacterSheet.mockReturnValue(save$);
          component.onRollPrayerDice();
          vi.advanceTimersByTime(800);
          component.onRollPrayerDice();

          save$.error(new Error('fail'));

          expect(component.lastPrayerDiceRoll()).not.toBeNull();
        });

        it('clears the saving indicator after a failed save', () => {
          createComponent('1', of(seraphSheet()));
          fixture.detectChanges();
          rollFaces([3, 1]);
          mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));

          component.onRollPrayerDice();
          vi.advanceTimersByTime(800);

          expect(component.isSavingPrayerDice()).toBe(false);
        });
      });
    });

    describe('martial stance activation', () => {
      it('activates a stance and spends 1 Focus', () => {
        createComponent('1', of({
          ...mockResponse,
          subclassCards: [martialArtistSubclass()],
          focusMarked: 2,
          knownMartialStances: [buildStance(1, 'Aggressive Stance', 1)],
        }));
        fixture.detectChanges();

        component.onActivateMartialStance(1);

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { activeMartialStanceId: 1, focusMarked: 1 });
        expect(component.activeMartialStanceId()).toBe(1);
        expect(component.markedFocus()).toBe(1);
      });

      it('does not activate a stance when Focus is empty', () => {
        createComponent('1', of({
          ...mockResponse,
          subclassCards: [martialArtistSubclass()],
          focusMarked: 0,
          knownMartialStances: [buildStance(1, 'Aggressive Stance', 1)],
        }));
        fixture.detectChanges();

        component.onActivateMartialStance(1);

        expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
      });

      it('rolls back the optimistic update on save error', () => {
        createComponent('1', of({
          ...mockResponse,
          subclassCards: [martialArtistSubclass()],
          focusMarked: 2,
          knownMartialStances: [buildStance(1, 'Aggressive Stance', 1)],
        }));
        mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));
        fixture.detectChanges();

        component.onActivateMartialStance(1);

        expect(component.activeMartialStanceId()).toBeNull();
        expect(component.markedFocus()).toBe(2);
      });

      it('clears the active stance', () => {
        createComponent('1', of({
          ...mockResponse,
          subclassCards: [martialArtistSubclass()],
          activeMartialStanceId: 1,
          knownMartialStances: [buildStance(1, 'Aggressive Stance', 1)],
        }));
        fixture.detectChanges();

        component.onClearMartialStance();

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { clearActiveMartialStance: true });
        expect(component.activeMartialStanceId()).toBeNull();
      });
    });

    describe('transformation mechanics', () => {
      it('updates Vampire Feed tokens', () => {
        createComponent('1', of({ ...mockResponse, transformationCardId: 5, transformationCard: buildTransformationCard('Vampire'), transformationTokens: 2 }));
        fixture.detectChanges();

        component.onTransformationTokensChange(3);

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { transformationTokens: 3 });
        expect(component.transformationTokens()).toBe(3);
      });

      it('toggles Wolf Form', () => {
        createComponent('1', of({ ...mockResponse, transformationCardId: 5, transformationCard: buildTransformationCard('Werewolf'), wolfFormActive: false }));
        fixture.detectChanges();

        component.onWolfFormToggle(true);

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { wolfFormActive: true });
        expect(component.wolfFormActive()).toBe(true);
      });
    });

    describe('transformation acquisition', () => {
      it('sends transformationCardId and optimistically attaches the card on selection', () => {
        createComponent('1', of({ ...mockResponse, transformationCardId: undefined, transformationCard: undefined }));
        mockTransformationCardService.getAllTransformationCards.mockReturnValue(of([buildTransformationCard('Vampire')]));
        fixture.detectChanges();

        component.onTransformationSelected(5);

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { transformationCardId: 5 });
        expect(component.transformationCard()?.name).toBe('Vampire');
      });

      it('replaces rather than adds when changing to a different card', () => {
        createComponent('1', of({ ...mockResponse, transformationCardId: 5, transformationCard: buildTransformationCard('Vampire') }));
        mockTransformationCardService.getAllTransformationCards.mockReturnValue(of([
          buildTransformationCard('Vampire'),
          { ...buildTransformationCard('Werewolf'), id: 6 },
        ]));
        fixture.detectChanges();

        component.onTransformationSelected(6);

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { transformationCardId: 6 });
        expect(mockService.updateCharacterSheet).toHaveBeenCalledTimes(1);
        expect(component.transformationCard()?.id).toBe(6);
      });

      it('sends clearTransformationCard on removal', () => {
        createComponent('1', of({ ...mockResponse, transformationCardId: 5, transformationCard: buildTransformationCard('Vampire') }));
        fixture.detectChanges();

        component.onTransformationRemoved();

        expect(mockService.updateCharacterSheet).toHaveBeenCalledWith(1, { clearTransformationCard: true });
        expect(component.transformationCard()).toBeNull();
      });

      it('rolls back the optimistic selection when the request fails', () => {
        createComponent('1', of({ ...mockResponse, transformationCardId: undefined, transformationCard: undefined }));
        mockTransformationCardService.getAllTransformationCards.mockReturnValue(of([buildTransformationCard('Vampire')]));
        fixture.detectChanges();
        mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));

        component.onTransformationSelected(5);

        expect(component.transformationCard()).toBeNull();
      });

      it('rolls back the optimistic removal when the request fails', () => {
        createComponent('1', of({ ...mockResponse, transformationCardId: 5, transformationCard: buildTransformationCard('Vampire') }));
        mockTransformationCardService.getAllTransformationCards.mockReturnValue(of([buildTransformationCard('Vampire')]));
        fixture.detectChanges();
        mockService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('fail')));

        component.onTransformationRemoved();

        expect(component.transformationCard()?.name).toBe('Vampire');
      });

      it('does nothing when a non-owner attempts to select a card', () => {
        createComponent('1', of({ ...mockResponse, transformationCardId: undefined, transformationCard: undefined }));
        mockAuthService.user.mockReturnValue({ id: 999, username: 'other', email: 'other@test.com', role: 'USER', createdAt: '', lastModifiedAt: '' });
        fixture.detectChanges();

        component.onTransformationSelected(5);

        expect(mockService.updateCharacterSheet).not.toHaveBeenCalled();
      });
    });
  });

  describe('Companions', () => {
    function beastboundSubclass(): SubclassCardResponse {
      return {
        id: 30,
        name: 'Beastbound',
        features: [{ id: 3, name: 'Companion', description: 'An animal companion.', featureType: 'SUBCLASS' }],
      };
    }

    function buildCompanion(overrides: Partial<CompanionApiResponse> = {}): CompanionApiResponse {
      return {
        id: 1,
        characterSheetId: 1,
        name: 'Forest Wolf',
        evasion: 10,
        baseEvasion: 10,
        attackName: 'Bite',
        attackRange: 'MELEE',
        baseAttackRange: 'MELEE',
        damageDice: 'D6',
        baseDamageDice: 'D6',
        attackDiceCount: 1,
        damageType: 'PHYSICAL',
        stressMax: 3,
        baseStressMax: 3,
        stressMarked: 0,
        outOfScene: false,
        origin: 'SUBCLASS_FEATURE',
        advancesOnLevelUp: true,
        trainings: [],
        remainingByOption: {},
        createdAt: '',
        lastModifiedAt: '',
        ...overrides,
      };
    }

    describe('panel gating', () => {
      it('hides the panel without the Companion feature, the flag, or any companion', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [] }));
        fixture.detectChanges();

        expect(component.showCompanionsSection()).toBe(false);
      });

      it('shows the panel when the character has the Companion feature', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [beastboundSubclass()] }));
        fixture.detectChanges();

        expect(component.showCompanionsSection()).toBe(true);
      });

      it('shows the panel when a GM has enabled companions', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [], companionsEnabled: true }));
        fixture.detectChanges();

        expect(component.showCompanionsSection()).toBe(true);
      });

      it('keeps showing the panel for an existing companion after the flag is turned back off', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [], companionsEnabled: false }));
        mockCompanionService.getCompanions.mockReturnValue(of([buildCompanion()]));
        fixture.detectChanges();

        expect(component.showCompanionsSection()).toBe(true);
      });

      it('only gates creation on the feature or the flag, not existing companion count', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [], companionsEnabled: false }));
        mockCompanionService.getCompanions.mockReturnValue(of([buildCompanion()]));
        fixture.detectChanges();

        expect(component.canAddCompanion()).toBe(false);
      });

      it('lets an ADMIN manage companions even without owning the sheet', () => {
        createComponent('1', of({ ...mockResponse, ownerId: 999 }));
        mockAuthService.isAdmin.mockReturnValue(true);
        fixture.detectChanges();

        expect(component.canManageCompanions()).toBe(true);
      });

      it('does not let a non-owner, non-admin manage companions', () => {
        createComponent('1', of({ ...mockResponse, ownerId: 999 }));
        fixture.detectChanges();

        expect(component.canManageCompanions()).toBe(false);
      });
    });

    describe('class feature reminders', () => {
      it('is empty without the Specialization/Mastery features', () => {
        createComponent('1', of({ ...mockResponse, subclassCards: [beastboundSubclass()] }));
        fixture.detectChanges();

        expect(component.companionFeatureReminders()).toEqual([]);
      });

      it('includes Battle-Bonded once the Specialization feature is present', () => {
        const specialization: SubclassCardResponse = {
          id: 31,
          name: 'Beastbound Specialization',
          features: [
            { id: 4, name: 'Expert Training', description: '', featureType: 'SUBCLASS' },
            { id: 5, name: 'Battle-Bonded', description: '', featureType: 'SUBCLASS' },
          ],
        };
        createComponent('1', of({ ...mockResponse, subclassCards: [beastboundSubclass(), specialization] }));
        fixture.detectChanges();

        expect(component.companionFeatureReminders().map(r => r.label)).toEqual(['Battle-Bonded']);
      });

      it('passes classFeatureReminders through to the companion panel', () => {
        const specialization: SubclassCardResponse = {
          id: 31,
          name: 'Beastbound Specialization',
          features: [{ id: 5, name: 'Battle-Bonded', description: '', featureType: 'SUBCLASS' }],
        };
        createComponent('1', of({ ...mockResponse, subclassCards: [beastboundSubclass(), specialization] }));
        mockCompanionService.getCompanions.mockReturnValue(of([buildCompanion()]));
        fixture.detectChanges();

        const el: HTMLElement = fixture.nativeElement;
        // Scoped to app-companion-panel: `.expandable-card__header` is shared by every card type
        // on the sheet (weapons, armor, items...), so an unscoped query can pick up the wrong one.
        const header = el.querySelector<HTMLButtonElement>('app-companion-panel .expandable-card__header');
        expect(header).toBeTruthy();
        header!.click();
        fixture.detectChanges();

        expect(el.querySelector('app-companion-panel .companion-reminder')?.textContent).toContain('Battle-Bonded');
      });
    });

    describe('Hope slot bonus', () => {
      it('passes companionGrantedHopeSlots through as the Hope tracker bonusCount', () => {
        createComponent('1', of({ ...mockResponse, companionGrantedHopeSlots: 1, hopeMax: 3, hopeMarked: 0 }));
        fixture.detectChanges();

        const el: HTMLElement = fixture.nativeElement;
        const hopeBoxes = el.querySelectorAll('#hope-1, #hope-2, #hope-3, #hope-4');
        expect(hopeBoxes.length).toBe(4);
      });

      it('clamps hopeMarked when the derived total shrinks below the stored value', () => {
        createComponent('1', of({ ...mockResponse, companionGrantedHopeSlots: 0, hopeMax: 3, hopeMarked: 3 }));
        fixture.detectChanges();

        expect(component.markedHope()).toBe(3);
      });
    });

    describe('create', () => {
      it('adds the returned companion to the list on success', () => {
        createComponent('1');
        fixture.detectChanges();
        mockCompanionService.createCompanion.mockReturnValue(of(buildCompanion({ id: 7, name: 'Wolf' })));

        component.onCompanionCreated({
          payload: { characterSheetId: 1, name: 'Wolf', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
          experiences: [],
        });

        expect(component.companions().map(c => c.id)).toContain(7);
      });

      it('creates a companion Experience for each complete row', () => {
        createComponent('1');
        fixture.detectChanges();
        mockCompanionService.createCompanion.mockReturnValue(of(buildCompanion({ id: 7 })));
        mockService.createExperience.mockReturnValue(of({ id: 99, companionId: 7, description: 'Tracker', modifier: 2 }));

        component.onCompanionCreated({
          payload: { characterSheetId: 1, name: 'Wolf', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
          experiences: [{ name: 'Tracker', modifier: 2 }, { name: '', modifier: null }],
        });

        expect(mockService.createExperience).toHaveBeenCalledTimes(1);
        expect(mockService.createExperience).toHaveBeenCalledWith({ companionId: 7, description: 'Tracker', modifier: 2 });
      });

      it('shows an error and does not add anything on failure', () => {
        createComponent('1');
        fixture.detectChanges();
        mockCompanionService.createCompanion.mockReturnValue(throwError(() => new Error('fail')));

        component.onCompanionCreated({
          payload: { characterSheetId: 1, name: 'Wolf', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
          experiences: [],
        });

        expect(component.companions()).toEqual([]);
        expect(component.companionError()).toBeTruthy();
      });

      it('does nothing for a non-owner', () => {
        createComponent('1', of({ ...mockResponse, ownerId: 999 }));
        fixture.detectChanges();

        component.onCompanionCreated({
          payload: { characterSheetId: 1, name: 'Wolf', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
          experiences: [],
        });

        expect(mockCompanionService.createCompanion).not.toHaveBeenCalled();
      });
    });

    describe('update', () => {
      it('replaces the companion in the list on success', () => {
        createComponent('1');
        mockCompanionService.getCompanions.mockReturnValue(of([buildCompanion({ id: 1, name: 'Forest Wolf' })]));
        fixture.detectChanges();
        mockCompanionService.updateCompanion.mockReturnValue(of(buildCompanion({ id: 1, name: 'Renamed Wolf' })));

        component.onCompanionUpdated({ id: 1, payload: { name: 'Renamed Wolf' } });

        expect(component.companions()[0].name).toBe('Renamed Wolf');
      });

      it('rolls back to the previous companion on failure', () => {
        createComponent('1');
        mockCompanionService.getCompanions.mockReturnValue(of([buildCompanion({ id: 1, name: 'Forest Wolf' })]));
        fixture.detectChanges();
        mockCompanionService.updateCompanion.mockReturnValue(throwError(() => new Error('fail')));

        component.onCompanionUpdated({ id: 1, payload: { name: 'Renamed Wolf' } });

        expect(component.companions()[0].name).toBe('Forest Wolf');
      });
    });

    describe('delete', () => {
      it('optimistically removes the companion', () => {
        createComponent('1');
        mockCompanionService.getCompanions.mockReturnValue(of([buildCompanion({ id: 1 })]));
        fixture.detectChanges();
        mockCompanionService.deleteCompanion.mockReturnValue(of(undefined));

        component.onCompanionDeleted(1);

        expect(component.companions()).toEqual([]);
      });

      it('restores the companion if the delete fails', () => {
        const companion = buildCompanion({ id: 1 });
        createComponent('1');
        mockCompanionService.getCompanions.mockReturnValue(of([companion]));
        fixture.detectChanges();
        mockCompanionService.deleteCompanion.mockReturnValue(throwError(() => new Error('fail')));

        component.onCompanionDeleted(1);

        expect(component.companions()).toEqual([companion]);
      });
    });

    describe('Stress', () => {
      it('optimistically marks Stress and PUTs the new value', () => {
        createComponent('1');
        mockCompanionService.getCompanions.mockReturnValue(of([buildCompanion({ id: 1, stressMarked: 0 })]));
        fixture.detectChanges();
        mockCompanionService.updateCompanion.mockReturnValue(of(buildCompanion({ id: 1, stressMarked: 1 })));

        component.onCompanionStressChanged({ companionId: 1, stressMarked: 1 });

        expect(component.companions()[0].stressMarked).toBe(1);
        expect(mockCompanionService.updateCompanion).toHaveBeenCalledWith(1, { stressMarked: 1 });
      });

      it('rolls back Stress on failure', () => {
        createComponent('1');
        mockCompanionService.getCompanions.mockReturnValue(of([buildCompanion({ id: 1, stressMarked: 0 })]));
        fixture.detectChanges();
        mockCompanionService.updateCompanion.mockReturnValue(throwError(() => new Error('fail')));

        component.onCompanionStressChanged({ companionId: 1, stressMarked: 1 });

        expect(component.companions()[0].stressMarked).toBe(0);
      });

      it('routes "mark Armor instead" through the existing Armor pipeline, clamped to the Armor score', () => {
        createComponent('1', of({
          ...mockResponse,
          armorMarked: 1,
          inventoryArmors: [{ id: 200, armorId: 200, equipped: true, armor: { id: 200, name: 'Chainmail', baseScore: 5, features: [] } }],
        }));
        fixture.detectChanges();

        component.onCompanionMarkArmorInstead();

        expect(component.markedArmor()).toBe(2);
      });

      it('clamps "mark Armor instead" at the Armor score even if already full', () => {
        createComponent('1', of({
          ...mockResponse,
          armorMarked: 3,
          inventoryArmors: [{ id: 200, armorId: 200, equipped: true, armor: { id: 200, name: 'Chainmail', baseScore: 3, features: [] } }],
        }));
        fixture.detectChanges();

        component.onCompanionMarkArmorInstead();

        expect(component.markedArmor()).toBe(3);
      });
    });
  });
});
