import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { defer, of, Subject, throwError } from 'rxjs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LevelUp } from './level-up';
import { CharacterSheetService } from '../../core/services/character-sheet.service';
import { AuthService } from '../../core/services/auth.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { SubclassService } from '../../shared/services/subclass.service';
import { MartialStanceService } from '../../shared/services/martial-stance.service';
import { CompanionService } from '../../shared/services/companion.service';
import { CharacterSheetResponse } from '../create-character/models/character-sheet-api.model';
import { CardData } from '../../shared/components/daggerheart-card/daggerheart-card.model';
import { AdvancementChoice, CompanionTrainingEligibility, LevelUpOptionsResponse } from './models/level-up-api.model';
import { SubclassCardResponse, SubclassFeatureResponse } from '../../shared/models/subclass-api.model';
import { CompanionApiResponse } from '../../shared/models/companion-api.model';

function makeSubclassCardWithBonus(id: number, value: number): SubclassCardResponse {
  return {
    id,
    name: `Bonus Card ${id}`,
    cardType: 'SUBCLASS',
    expansionId: 1,
    isOfficial: true,
    featureIds: [1],
    features: [{
      id: 1,
      name: 'Bonus Feature',
      description: '',
      featureType: 'PASSIVE',
      expansionId: 1,
      costTagIds: [],
      costTags: [],
      modifiers: [{ target: 'BONUS_DOMAIN_CARD_SELECTIONS', operation: 'ADD', value }],
    }],
    costTagIds: [],
    costTags: [],
    subclassPathId: 1,
    level: 'SPECIALIZATION',
    createdAt: '',
    lastModifiedAt: '',
  };
}

function makeSheetResponse(overrides: Partial<CharacterSheetResponse> = {}): CharacterSheetResponse {
  return {
    id: 1,
    name: 'Kael',
    level: 4,
    evasion: 10,
    armorMax: 3,
    armorMarked: 0,
    majorDamageThreshold: 5,
    severeDamageThreshold: 10,
    agilityModifier: 2,
    agilityMarked: false,
    strengthModifier: 0,
    strengthMarked: true,
    finesseModifier: 1,
    finesseMarked: false,
    instinctModifier: -1,
    instinctMarked: false,
    presenceModifier: 0,
    presenceMarked: false,
    knowledgeModifier: 0,
    knowledgeMarked: false,
    hitPointMax: 8,
    hitPointMarked: 2,
    stressMax: 6,
    stressMarked: 0,
    hopeMax: 5,
    hopeMarked: 1,
    gold: 25,
    ownerId: 1,
    proficiency: 1,
    equippedDomainCardIds: [10, 11],
    vaultDomainCardIds: [12],
    communityCardIds: [],
    ancestryCardIds: [],
    subclassCardIds: [100],
    domainCardIds: [10, 11, 12],
    inventoryWeapons: [],
    inventoryArmors: [],
    inventoryItems: [],
    experienceIds: [200, 201],
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
    experiences: [
      { id: 200, characterSheetId: 1, description: 'Survived the wastes', modifier: 2 },
      { id: 201, characterSheetId: 1, description: 'Learned to fight', modifier: 1 },
    ],
    subclassCards: [
      { id: 100, name: 'Guardian Foundation', associatedClassName: 'Guardian', subclassPathName: 'Stalwart', level: 'Foundation' },
    ],
    domainCards: [
      { id: 10, name: 'Shield Bash', associatedDomainId: 1, level: 2 },
      { id: 11, name: 'Iron Will', associatedDomainId: 1, level: 3 },
      { id: 12, name: 'Taunt', associatedDomainId: 3, level: 1 },
    ],
    ...overrides,
  };
}

function makeOptionsResponse(overrides: Partial<LevelUpOptionsResponse> = {}): LevelUpOptionsResponse {
  return {
    currentLevel: 4,
    nextLevel: 5,
    currentTier: 2,
    nextTier: 3,
    tierTransition: true,
    availableAdvancements: [
      { type: 'BOOST_TRAITS', description: '+1 to two traits', cost: 1, limitPerTier: 3, usedInTier: 0, remaining: 3, mutuallyExclusiveWith: [], unavailableReason: null },
      { type: 'GAIN_HP', description: '+1 HP', cost: 1, limitPerTier: 2, usedInTier: 0, remaining: 2, mutuallyExclusiveWith: [], unavailableReason: null },
      { type: 'GAIN_STRESS', description: '+1 Stress', cost: 1, limitPerTier: 2, usedInTier: 0, remaining: 2, mutuallyExclusiveWith: [], unavailableReason: null },
      { type: 'BOOST_EVASION', description: '+1 Evasion', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: [], unavailableReason: null },
      { type: 'GAIN_DOMAIN_CARD', description: 'Extra card', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 2, mutuallyExclusiveWith: [], unavailableReason: null },
      { type: 'BOOST_PROFICIENCY', description: '+1 Proficiency', cost: 2, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: [], unavailableReason: null },
      { type: 'MULTICLASS', description: 'Multiclass', cost: 2, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['UPGRADE_SUBCLASS'], unavailableReason: null },
    ],
    domainCardLevelCap: 10,
    gainDomainCardLevelCap: 10,
    gainDomainCardLevelCaps: [10, 10],
    accessibleDomainIds: [1, 3],
    domainAccess: [{ domainId: 1, maxLevel: 10 }, { domainId: 3, maxLevel: 10 }],
    equippedDomainCardCount: 2,
    maxEquippedDomainCards: 5,
    ...overrides,
  };
}

function makeCompanionResponse(overrides: Partial<CompanionApiResponse> = {}): CompanionApiResponse {
  return {
    id: 7,
    characterSheetId: 1,
    name: 'Rufus',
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
    experiences: [],
    createdAt: '',
    lastModifiedAt: '',
    ...overrides,
  };
}

function makeCompanionTraining(overrides: Partial<CompanionTrainingEligibility> = {}): CompanionTrainingEligibility {
  return {
    companionId: 7,
    name: 'Rufus',
    currentStats: makeCompanionResponse(),
    availableOptions: [{ option: 'AWARE', remaining: 3 }],
    picksAvailable: 1,
    ...overrides,
  };
}

function makeBeastboundCard(
  id: number,
  level: SubclassCardResponse['level'],
  features: Partial<SubclassFeatureResponse>[] = [{ name: 'Companion', featureType: 'SUBCLASS' }],
): SubclassCardResponse {
  return {
    id,
    name: `Beastbound Card ${id}`,
    cardType: 'SUBCLASS',
    expansionId: 1,
    isOfficial: true,
    featureIds: [1],
    features: features.map((f, i) => ({
      id: i + 1,
      name: f.name ?? 'feat',
      description: '',
      featureType: f.featureType ?? 'PASSIVE',
      expansionId: 1,
      costTagIds: [],
      costTags: [],
    })),
    costTagIds: [],
    costTags: [],
    subclassPathId: 1,
    level,
    createdAt: '',
    lastModifiedAt: '',
  };
}

describe('LevelUp', () => {
  let fixture: ComponentFixture<LevelUp>;
  let component: LevelUp;
  let mockCharacterSheetService: {
    getCharacterSheet: ReturnType<typeof vi.fn>;
    getLevelUpOptions: ReturnType<typeof vi.fn>;
    levelUp: ReturnType<typeof vi.fn>;
    undoLevelUp: ReturnType<typeof vi.fn>;
    updateCharacterSheet: ReturnType<typeof vi.fn>;
    createExperience: ReturnType<typeof vi.fn>;
    deleteExperience: ReturnType<typeof vi.fn>;
  };
  let mockAuthService: { user: ReturnType<typeof vi.fn> };
  let mockSubclassService: { getCachedCardResponseById: ReturnType<typeof vi.fn> };
  let mockMartialStanceService: { getAllMartialStances: ReturnType<typeof vi.fn> };
  let mockCompanionService: {
    getCompanions: ReturnType<typeof vi.fn>;
    createCompanion: ReturnType<typeof vi.fn>;
    updateCompanion: ReturnType<typeof vi.fn>;
  };
  let mockRouter: Router;

  function createComponent(
    id: string,
    sheetResponse = of(makeSheetResponse()),
    optionsResponse = of(makeOptionsResponse()),
    subclassCards: ReadonlyMap<number, SubclassCardResponse> = new Map(),
    activeCompanions: CompanionApiResponse[] = [],
  ) {
    mockCharacterSheetService = {
      getCharacterSheet: vi.fn().mockReturnValue(sheetResponse),
      getLevelUpOptions: vi.fn().mockReturnValue(optionsResponse),
      levelUp: vi.fn().mockReturnValue(of({ characterSheet: makeSheetResponse({ level: 5 }), advancementLogId: 1, appliedChanges: [] })),
      undoLevelUp: vi.fn().mockReturnValue(of(makeSheetResponse({ level: 3 }))),
      updateCharacterSheet: vi.fn().mockReturnValue(of(makeSheetResponse())),
      createExperience: vi.fn().mockReturnValue(of({ id: 300, description: 'x', modifier: 2 })),
      deleteExperience: vi.fn().mockReturnValue(of(undefined)),
    };
    mockAuthService = {
      user: vi.fn().mockReturnValue({ id: 1, username: 'test', email: 'test@test.com', role: 'USER', createdAt: '', lastModifiedAt: '' }),
    };
    mockSubclassService = {
      getCachedCardResponseById: vi.fn((cardId: number) => subclassCards.get(cardId)),
    };
    mockMartialStanceService = {
      getAllMartialStances: vi.fn().mockReturnValue(of([])),
    };
    mockCompanionService = {
      getCompanions: vi.fn().mockReturnValue(of(activeCompanions)),
      createCompanion: vi.fn().mockReturnValue(of(makeCompanionResponse({ id: 999 }))),
      updateCompanion: vi.fn().mockReturnValue(of(makeCompanionResponse({ id: 999 }))),
    };
    TestBed.configureTestingModule({
      imports: [LevelUp],
      providers: [
        provideRouter([]),
        { provide: CharacterSheetService, useValue: mockCharacterSheetService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: SubclassService, useValue: mockSubclassService },
        { provide: MartialStanceService, useValue: mockMartialStanceService },
        { provide: CompanionService, useValue: mockCompanionService },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => id } } } },
      ],
    });
    mockRouter = TestBed.inject(Router);
    vi.spyOn(mockRouter, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(LevelUp);
    component = fixture.componentInstance;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('creates the component', () => {
    createComponent('1');
    fixture.detectChanges();

    expect(component).toBeTruthy();
  });

  it('shows loading state initially', () => {
    createComponent('1');

    expect(component.loading()).toBe(true);
  });

  it('sets error for invalid ID', () => {
    createComponent('abc');
    fixture.detectChanges();

    expect(component.error()).toBe('Invalid character ID.');
    expect(component.loading()).toBe(false);
  });

  it('loads character sheet and level-up options on init', () => {
    createComponent('1');
    fixture.detectChanges();

    expect(mockCharacterSheetService.getCharacterSheet).toHaveBeenCalledWith(1, expect.any(Array));
    expect(mockCharacterSheetService.getLevelUpOptions).toHaveBeenCalledWith(1);
    expect(component.loading()).toBe(false);
    expect(component.characterSheet()).not.toBeNull();
    expect(component.levelUpOptions()).not.toBeNull();
  });

  it('sets error when not the owner', () => {
    mockAuthService = {
      user: vi.fn().mockReturnValue({ id: 999, username: 'other', email: 'other@test.com', role: 'USER', createdAt: '', lastModifiedAt: '' }),
    };

    TestBed.configureTestingModule({
      imports: [LevelUp],
      providers: [
        provideRouter([]),
        { provide: CharacterSheetService, useValue: {
          getCharacterSheet: vi.fn().mockReturnValue(of(makeSheetResponse())),
          getLevelUpOptions: vi.fn().mockReturnValue(of(makeOptionsResponse())),
          levelUp: vi.fn(),
          undoLevelUp: vi.fn(),
        }},
        { provide: AuthService, useValue: mockAuthService },
        { provide: CompanionService, useValue: { getCompanions: vi.fn().mockReturnValue(of([])) } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '1' } } } },
      ],
    });
    fixture = TestBed.createComponent(LevelUp);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.error()).toBe('You do not own this character.');
  });

  it('computes visible tabs for tier transition', () => {
    createComponent('1');
    fixture.detectChanges();

    const tabIds = component.visibleTabs().map(t => t.id);
    expect(tabIds).toContain('tier-achievements');
    expect(tabIds).toHaveLength(5);
  });

  it('computes visible tabs for non-tier transition', () => {
    createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse({ tierTransition: false, currentTier: 2, nextTier: 2 })));
    fixture.detectChanges();

    const tabIds = component.visibleTabs().map(t => t.id);
    expect(tabIds).not.toContain('tier-achievements');
    expect(tabIds).toHaveLength(4);
  });

  it('sets active tab to first visible tab', () => {
    createComponent('1');
    fixture.detectChanges();

    expect(component.activeTab()).toBe('tier-achievements');
  });

  it('sets error on service failure', () => {
    createComponent('1', throwError(() => new Error('fail')));
    fixture.detectChanges();

    expect(component.error()).toBe('Failed to load level-up data.');
  });

  describe('wizard navigation', () => {
    it('onTabSelected updates active tab', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onTabSelected('advancements');

      expect(component.activeTab()).toBe('advancements');
    });

    it('domain-trades tab auto-completes on selection', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onTabSelected('domain-trades');

      expect(component.completedSteps().has('domain-trades')).toBe(true);
    });
  });

  describe('what the step on screen still needs', () => {
    it('comes from the step itself and clears when the step completes', () => {
      createComponent('1');
      fixture.detectChanges();
      expect(component.missingText()).toBe('Describe your new Experience to continue.');

      const input = (fixture.nativeElement as HTMLElement).querySelector('#new-experience') as HTMLInputElement;
      input.value = 'Saved the village';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(component.missingText()).toBeNull();
      expect(component.completedSteps().has('tier-achievements')).toBe(true);
    });

    it('is null on a step that has nothing to say', () => {
      createComponent('1');
      fixture.detectChanges();
      component.activeTab.set('review');
      fixture.detectChanges();

      expect(component.missingText()).toBeNull();
    });
  });

  describe('step completion', () => {
    it('experience description marks tier-achievements complete', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onExperienceDescriptionChanged('Defeated the dragon');

      expect(component.completedSteps().has('tier-achievements')).toBe(true);
    });

    it('empty experience description removes tier-achievements completion', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onExperienceDescriptionChanged('text');
      component.onExperienceDescriptionChanged('');

      expect(component.completedSteps().has('tier-achievements')).toBe(false);
    });

    it('2 advancements marks step complete', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);

      expect(component.completedSteps().has('advancements')).toBe(true);
    });

    it.each<[string, AdvancementChoice[], boolean]>([
      ['one two-slot advancement', [{ type: 'BOOST_PROFICIENCY' }], true],
      ['a two-slot advancement picked twice', [{ type: 'BOOST_PROFICIENCY' }, { type: 'BOOST_PROFICIENCY' }], false],
      ['a multiclass with no domain', [{ type: 'MULTICLASS', subclassCardId: 900 }], false],
      ['a multiclass with a domain', [{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }], true],
      ['a trait boost with one trait', [{ type: 'GAIN_HP' }, { type: 'BOOST_TRAITS', traits: ['AGILITY'] }], false],
    ])('judges %s', (_, choices, complete) => {
      createComponent('1');
      fixture.detectChanges();

      component.onAdvancementsChanged(choices);

      expect(component.completedSteps().has('advancements')).toBe(complete);
    });

    it('domain card selection marks step complete', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);

      expect(component.completedSteps().has('domain-card')).toBe(true);
    });
  });

  describe('submission', () => {
    it('calls levelUp service on submit', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      expect(mockCharacterSheetService.levelUp).toHaveBeenCalledWith(1, expect.objectContaining({
        advancements: [{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }],
        newDomainCardId: 50,
      }));
    });

    it('navigates on successful submit', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/character', 1]);
    });
  });

  describe('unfinished steps', () => {
    it('names the step holding up Next, even when it is an earlier one', () => {
      createComponent('1');
      fixture.detectChanges();
      component.onExperienceDescriptionChanged('Defeated the dragon');
      TestBed.inject(PreferencesService).setSheetLayout('classic');
      component.activeTab.set('domain-trades');
      fixture.detectChanges();

      expect(component.blockedText()).toBe('Finish Advancements to continue.');
      expect((fixture.nativeElement as HTMLElement).querySelector('.blocking-step')?.textContent)
        .toBe('Finish Advancements to continue.');
    });

    it('says nothing once Next is open', () => {
      createComponent('1');
      fixture.detectChanges();
      component.onExperienceDescriptionChanged('Defeated the dragon');
      fixture.detectChanges();

      expect(component.blockedText()).toBeNull();
    });

    it('does not submit and names the unfinished step', () => {
      createComponent('1');
      fixture.detectChanges();
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);

      component.onSubmit();

      expect(mockCharacterSheetService.levelUp).not.toHaveBeenCalled();
      expect(component.submitError()).toContain('Advancements');
    });

    it('stays on Review once the level-up is saved and only the stances are left to retry', () => {
      createComponent('1', of(makeSheetResponse({
        subclassCards: [{ id: 100, name: 'Brawler', features: [{ name: 'Stance Fighter', description: '' }] }],
      })));
      fixture.detectChanges();
      mockCharacterSheetService.updateCharacterSheet.mockReturnValue(throwError(() => new Error('down')));
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onMartialStanceSelected([9]);
      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onTabSelected('review');
      component.onSubmit();

      component.onTabSelected('advancements');

      expect(component.activeTab()).toBe('review');
      expect(component.submitLabel()).toBe('Finish saving');
    });
  });

  describe('while the level-up is being saved', () => {
    let response: Subject<unknown>;
    const nav = () => Array.from((fixture.nativeElement as HTMLElement)
      .querySelectorAll<HTMLButtonElement>('.arrow-prev, .arrow-next, .level-down-btn'));

    beforeEach(() => {
      createComponent('1');
      fixture.detectChanges();
      response = new Subject();
      mockCharacterSheetService.levelUp.mockReturnValue(response);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onTabSelected('review');
      component.onSubmit();
      fixture.detectChanges();
    });

    it('stays on Review when another step is selected', () => {
      component.onTabSelected('advancements');

      expect(component.activeTab()).toBe('review');
    });

    it('disables Previous, Next and Level Down in classic', () => {
      TestBed.inject(PreferencesService).setSheetLayout('classic');
      fixture.detectChanges();

      expect(nav().map(b => b.disabled)).toEqual([true, true, true]);
    });

    it('closes Back, the submit button and Level Down in beta', () => {
      const el = fixture.nativeElement as HTMLElement;

      expect(el.querySelector<HTMLButtonElement>('.flow-footer__back')?.disabled).toBe(true);
      expect(el.querySelector('.flow-footer__next')?.getAttribute('aria-disabled')).toBe('true');
      expect(el.querySelector('.flow-footer__next')?.textContent?.trim()).toBe('Leveling Up...');
      expect(el.querySelector<HTMLButtonElement>('.level-down-btn')?.disabled).toBe(true);
    });

    it('shows every other step as disabled', () => {
      const markers = (fixture.nativeElement as HTMLElement).querySelectorAll('.chapter-marker:not(.active)');

      expect(Array.from(markers).every(m => m.getAttribute('aria-disabled') === 'true')).toBe(true);
    });

    it('does not send a second request', () => {
      component.onSubmit();

      expect(mockCharacterSheetService.levelUp).toHaveBeenCalledTimes(1);
    });

    it('opens the steps again when the level-up fails', () => {
      response.error(new Error('down'));
      fixture.detectChanges();

      component.onTabSelected('advancements');

      expect(component.activeTab()).toBe('advancements');
    });
  });

  describe('bonus domain card selections', () => {
    it('adds bonus slot when UPGRADE_SUBCLASS brings a BONUS_DOMAIN_CARD_SELECTIONS card', () => {
      const subclassCards = new Map([[500, makeSubclassCardWithBonus(500, 1)]]);
      createComponent(
        '1',
        of(makeSheetResponse()),
        of(makeOptionsResponse({
          nextLevel: 5,
          availableAdvancements: [
            { type: 'UPGRADE_SUBCLASS', description: 'Upgrade', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['MULTICLASS'], unavailableReason: null },
            { type: 'GAIN_HP', description: '+HP', cost: 1, limitPerTier: 2, usedInTier: 0, remaining: 2, mutuallyExclusiveWith: [], unavailableReason: null },
          ],
        })),
        subclassCards,
      );
      fixture.detectChanges();

      component.onAdvancementsChanged([
        { type: 'UPGRADE_SUBCLASS', subclassCardId: 500 },
        { type: 'GAIN_HP' },
      ]);

      expect(component.bonusDomainCardSlots()).toBe(1);
      expect(component.domainCardMaxSelections()).toBe(2);

      component.onDomainCardsSelected([
        { id: 70, name: 'Base', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
        { id: 71, name: 'Bonus', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
      ]);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      const submitted = mockCharacterSheetService.levelUp.mock.calls[0][1];
      expect(submitted.newDomainCardId).toBe(70);
      expect(submitted.advancements).toHaveLength(3);
      expect(submitted.advancements[2]).toEqual({ type: 'FEATURE_DOMAIN_CARD', domainCardId: 71 });
    });

    it('stacks GAIN_DOMAIN_CARD + bonus to require 3 domain card picks and emits correct mapping', () => {
      const subclassCards = new Map([[500, makeSubclassCardWithBonus(500, 1)]]);
      createComponent(
        '1',
        of(makeSheetResponse()),
        of(makeOptionsResponse({
          nextLevel: 5,
          availableAdvancements: [
            { type: 'UPGRADE_SUBCLASS', description: 'Upgrade', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['MULTICLASS'], unavailableReason: null },
            { type: 'GAIN_DOMAIN_CARD', description: 'Gain card', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: [], unavailableReason: null },
          ],
        })),
        subclassCards,
      );
      fixture.detectChanges();

      component.onAdvancementsChanged([
        { type: 'UPGRADE_SUBCLASS', subclassCardId: 500 },
        { type: 'GAIN_DOMAIN_CARD' },
      ]);

      expect(component.domainCardMaxSelections()).toBe(3);

      component.onDomainCardsSelected([
        { id: 70, name: 'Base', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
        { id: 71, name: 'Gain', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
        { id: 72, name: 'Bonus', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } },
      ]);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      const submitted = mockCharacterSheetService.levelUp.mock.calls[0][1];
      expect(submitted.newDomainCardId).toBe(70);
      const gain = submitted.advancements.find((a: { type: string }) => a.type === 'GAIN_DOMAIN_CARD');
      expect(gain.domainCardId).toBe(71);
      const bonus = submitted.advancements.filter((a: { type: string }) => a.type === 'FEATURE_DOMAIN_CARD');
      expect(bonus).toHaveLength(1);
      expect(bonus[0].domainCardId).toBe(72);
    });

    it('does not add bonus slots when subclass card is already owned (defense-in-depth)', () => {
      const subclassCards = new Map([[100, makeSubclassCardWithBonus(100, 1)]]);
      createComponent(
        '1',
        of(makeSheetResponse({ subclassCardIds: [100] })),
        of(makeOptionsResponse({
          nextLevel: 5,
          availableAdvancements: [
            { type: 'UPGRADE_SUBCLASS', description: 'Upgrade', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['MULTICLASS'], unavailableReason: null },
          ],
        })),
        subclassCards,
      );
      fixture.detectChanges();

      component.onAdvancementsChanged([
        { type: 'UPGRADE_SUBCLASS', subclassCardId: 100 },
        { type: 'GAIN_HP' },
      ]);

      expect(component.bonusDomainCardSlots()).toBe(0);
      expect(component.domainCardMaxSelections()).toBe(1);
    });
  });

  describe('domain cards follow the advancements', () => {
    const card = (id: number, level: number, domainId = 1): CardData =>
      ({ id, name: `Card ${id}`, description: '', cardType: 'domain', metadata: { domainId, level } });

    function setup(options: Partial<LevelUpOptionsResponse> = {}): void {
      createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse(options)));
      fixture.detectChanges();
    }

    it('requires a card for each extra-card advancement', () => {
      setup();
      component.onAdvancementsChanged([{ type: 'GAIN_DOMAIN_CARD' }, { type: 'GAIN_DOMAIN_CARD' }]);

      expect(component.domainCardMaxSelections()).toBe(3);
    });

    it('sends a different card for each extra-card advancement', () => {
      setup();
      component.onAdvancementsChanged([{ type: 'GAIN_DOMAIN_CARD' }, { type: 'GAIN_DOMAIN_CARD' }]);
      component.onDomainCardsSelected([card(70, 1), card(71, 1), card(72, 1)]);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      const submitted = mockCharacterSheetService.levelUp.mock.calls[0][1];
      expect(submitted.newDomainCardId).toBe(70);
      expect(submitted.advancements.map((a: AdvancementChoice) => a.domainCardId)).toEqual([71, 72]);
    });

    it('puts the lower-level card in the extra slot when that slot is capped', () => {
      setup({ gainDomainCardLevelCap: 4, gainDomainCardLevelCaps: [4] });
      component.onAdvancementsChanged([{ type: 'GAIN_DOMAIN_CARD' }, { type: 'GAIN_HP' }]);
      component.onDomainCardsSelected([card(70, 3), card(71, 5)]);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      const submitted = mockCharacterSheetService.levelUp.mock.calls[0][1];
      expect(submitted.newDomainCardId).toBe(71);
      expect(submitted.advancements[0].domainCardId).toBe(70);
    });

    it('gives a second extra card its own lower cap', () => {
      setup({ gainDomainCardLevelCap: 5, gainDomainCardLevelCaps: [5, 4] });
      component.onAdvancementsChanged([{ type: 'GAIN_DOMAIN_CARD' }, { type: 'GAIN_DOMAIN_CARD' }]);

      component.onDomainCardsSelected([card(70, 5), card(71, 5), card(72, 5)]);
      expect(component.completedSteps().has('domain-card')).toBe(false);

      component.onDomainCardsSelected([card(70, 5), card(71, 5), card(72, 4)]);
      expect(component.completedSteps().has('domain-card')).toBe(true);
    });

    it('blocks the step and explains when no pick fits the capped extra slot', () => {
      setup({ gainDomainCardLevelCap: 4, gainDomainCardLevelCaps: [4] });
      component.onAdvancementsChanged([{ type: 'GAIN_DOMAIN_CARD' }, { type: 'GAIN_HP' }]);
      component.onDomainCardsSelected([card(70, 5), card(71, 5)]);

      expect(component.completedSteps().has('domain-card')).toBe(false);
      expect(component.domainCardPicksBreakCap()).toBe(true);
      expect(component.domainCardCapNotice()).toContain('level 4 at most');
    });

    it('opens a newly multiclassed domain at half the new level, rounded up', () => {
      setup();
      component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);

      expect(component.domainAccess()).toContainEqual({ domainId: 7, maxLevel: 3 });
    });

    it('drops a card from the multiclass domain when the multiclass is undone', () => {
      setup();
      component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);
      component.onDomainCardsSelected([card(80, 3, 7)]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }]);

      expect(component.selectedDomainCards()).toEqual([]);
      expect(component.completedSteps().has('domain-card')).toBe(false);
    });

    it('keeps cards that are still legal when advancements change', () => {
      setup();
      component.onDomainCardsSelected([card(70, 1)]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }]);

      expect(component.selectedDomainCards().map(c => c.id)).toEqual([70]);
    });

    it('clears a trade for a card from a multiclass domain that is no longer chosen', () => {
      setup();
      component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);
      component.onTradeRowChanged({ tradedOut: component.ownedDomainCards().slice(1, 2), tradedIn: [card(80, 3, 7)], equipTradedIn: [] });
      component.onTradesChanged([{ tradeOutCardIds: [11], tradeInCardIds: [80], equipTradedInCardIds: [] }]);

      component.onAdvancementsChanged([{ type: 'GAIN_HP' }]);

      expect(component.trades()).toEqual([]);
      expect(component.tradeRow()).toBeNull();
      expect(component.completedSteps().has('domain-trades')).toBe(false);
    });

    it('stays incomplete until a card is unequipped to make room', () => {
      setup({ equippedDomainCardCount: 5 });
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_HP' }]);
      component.onDomainCardsSelected([card(70, 1)]);
      component.onEquippedIdsChanged([70]);
      expect(component.completedSteps().has('domain-card')).toBe(false);

      component.onUnequipCardIdChanged(10);
      expect(component.completedSteps().has('domain-card')).toBe(true);
    });

    it('sends a traded-in card to the vault when new cards take its slot', () => {
      setup({ maxEquippedDomainCards: 2 });
      component.onTradeRowChanged({ tradedOut: component.ownedDomainCards().slice(0, 1), tradedIn: [card(80, 1)], equipTradedIn: [80] });
      component.onTradesChanged([{ tradeOutCardIds: [10], tradeInCardIds: [80], equipTradedInCardIds: [80] }]);
      component.onDomainCardsSelected([card(70, 1)]);
      component.onUnequipCardIdChanged(10);

      component.onEquippedIdsChanged([70]);

      expect(component.trades()[0].equipTradedInCardIds).toEqual([]);
    });

    it('keeps the traded-in card equipped when a second new card is picked', () => {
      setup({ equippedDomainCardCount: 2, maxEquippedDomainCards: 2 });
      component.onAdvancementsChanged([{ type: 'GAIN_DOMAIN_CARD' }, { type: 'GAIN_HP' }]);
      component.onDomainCardsSelected([card(70, 1)]);
      component.onEquippedIdsChanged([70]);
      component.onUnequipCardIdChanged(10);
      component.onTradeRowChanged({ tradedOut: component.ownedDomainCards().slice(1, 2), tradedIn: [card(80, 1)], equipTradedIn: [80] });
      component.onTradesChanged([{ tradeOutCardIds: [11], tradeInCardIds: [80], equipTradedInCardIds: [80] }]);

      component.onDomainCardsSelected([card(70, 1), card(71, 1)]);

      expect(component.trades()[0].equipTradedInCardIds).toEqual([80]);
    });

    it('drops a trade when its incoming card is picked as a new card', () => {
      setup();
      component.onTradeRowChanged({ tradedOut: component.ownedDomainCards().slice(0, 1), tradedIn: [card(80, 1)], equipTradedIn: [] });
      component.onTradesChanged([{ tradeOutCardIds: [10], tradeInCardIds: [80], equipTradedInCardIds: [] }]);

      component.onDomainCardsSelected([card(80, 1)]);

      expect(component.trades()).toEqual([]);
    });

    it('waits for a trade with a card given up but none received', () => {
      setup();
      component.onTradeRowChanged({ tradedOut: component.ownedDomainCards().slice(0, 1), tradedIn: [], equipTradedIn: [] });
      component.onTradesChanged([]);

      expect(component.tradeUnfinished()).toBe(true);
    });

    it('sends each new card where the player put it', () => {
      setup();
      component.onAdvancementsChanged([{ type: 'GAIN_DOMAIN_CARD' }, { type: 'GAIN_HP' }]);
      component.onDomainCardsSelected([card(70, 1), card(71, 1)]);
      component.onEquippedIdsChanged([71]);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      const submitted = mockCharacterSheetService.levelUp.mock.calls[0][1];
      expect(submitted.equipNewDomainCard).toBeUndefined();
      expect(submitted.advancements[0].equipDomainCard).toBe(true);
    });

    it('offers vault cards for trading but not for unequipping', () => {
      setup();

      expect(component.ownedDomainCards().map(c => c.id)).toEqual([10, 11, 12]);
      expect(component.equippedDomainCards().map(c => c.id)).toEqual([10, 11]);
    });
  });

  describe('page surface', () => {
    function render(layout: 'classic' | 'beta', currentLevel = 4): HTMLElement {
      createComponent('1', undefined, of(makeOptionsResponse({ currentLevel })));
      TestBed.inject(PreferencesService).setSheetLayout(layout);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('never puts the dark flow surface on the classic layout', () => {
      const el = render('classic');

      expect(el.querySelector('.flow--sheet')).toBeNull();
      expect(el.querySelector('.page-shell--page')).toBeNull();
      expect(el.querySelector('.parchment-container')).toBeTruthy();
      expect(el.querySelector('.page-grain')).toBeTruthy();
    });

    it('puts the beta layout on the dark flow surface, without the parchment frame', () => {
      const el = render('beta');

      expect(el.querySelector('.level-up-page')?.classList.contains('flow--sheet')).toBe(true);
      expect(el.querySelector('.page-shell--page')).toBeTruthy();
      expect(el.querySelector('.parchment-container')).toBeNull();
      expect(el.querySelector('.page-grain')).toBeNull();
    });

    it('submits from the beta footer, and only there', () => {
      const el = render('beta');
      const submit = vi.spyOn(component, 'onSubmit').mockImplementation(() => undefined);
      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onTabSelected('review');
      fixture.detectChanges();

      expect(el.querySelector('app-level-up-review .btn--primary')).toBeNull();
      el.querySelector<HTMLButtonElement>('.flow-footer__next')!.click();
      expect(submit).toHaveBeenCalledTimes(1);
    });

    it.each([['beta', true], ['classic', false]] as const)('in %s, a failed save takes focus: %s', (layout, focused) => {
      const el = render(layout);
      component.onTabSelected('review');
      fixture.detectChanges();
      component.submitError.set('Failed to level up. Please try again.');
      fixture.detectChanges();

      expect(document.activeElement === el.querySelector('.review-error')).toBe(focused);
    });

    it('previews the choices so far in beta, with everything that modifies a stat loaded', () => {
      render('beta');
      component.onAdvancementsChanged([{ type: 'BOOST_EVASION' }]);

      expect(component.preview()?.stats).toContainEqual({ label: 'Evasion', before: 10, after: 11 });
      expect(mockCharacterSheetService.getCharacterSheet.mock.calls[0][1]).toEqual(
        expect.arrayContaining(['ancestryCards', 'communityCards', 'inventoryWeapons', 'inventoryArmors', 'modifiers']));
    });

    it('writes the choices so far on the character header in beta', () => {
      const el = render('beta');
      component.onAdvancementsChanged([{ type: 'BOOST_EVASION' }]);
      fixture.detectChanges();
      const read = (selector: string) => el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

      expect(read('app-flow-header h1')).toBe('Kael');
      expect(read('app-flow-header .level-badge__value')).toBe('4→ becomes 5');
      expect(read('app-flow-header .shield__value')).toBe('10→ becomes 11');
      expect(read('app-flow-header .flow-header__line--note')).toBe('Entering Tier 3');
      expect(el.querySelector('.level-up-header')).toBeNull();
    });

    it('loads and previews nothing extra in classic', () => {
      render('classic');

      expect(component.preview()).toBeNull();
      expect(mockCharacterSheetService.getCharacterSheet.mock.calls[0][1])
        .toEqual(['experiences', 'subclassCards', 'domainCards', 'features', 'costTags']);
    });

    it('lets the step say what is missing in the beta footer', () => {
      const el = render('beta');

      expect(el.querySelector('.flow-footer__missing')?.textContent).toBe('Describe your new Experience to continue.');
    });

    it('keeps Level Down in the classic header', () => {
      const el = render('classic');

      expect(el.querySelector('.level-up-header .level-down-btn')).toBeTruthy();
      expect(el.querySelectorAll('.level-down-btn')).toHaveLength(1);
      expect(el.querySelector('.level-down-btn--quiet')).toBeNull();
    });

    it('moves Level Down to the end of the beta page', () => {
      const el = render('beta');

      const button = el.querySelector<HTMLButtonElement>('.tab-content ~ .level-up-page__end .level-down-btn--quiet');
      expect(el.querySelectorAll('.level-down-btn')).toHaveLength(1);

      button?.click();
      expect(component.showLevelDownDialog()).toBe(true);
    });

    it.each([['classic', false], ['beta', true]] as const)('in %s, the Level Down dialog is dark: %s', (layout, dark) => {
      const el = render(layout);
      component.onLevelDownClick();
      fixture.detectChanges();

      expect(el.querySelector('.dialog-message')?.classList.contains('dialog-message--sheet')).toBe(dark);
    });

    it.each(['classic', 'beta'] as const)('offers no Level Down at level 1 in %s', (layout) => {
      expect(render(layout, 1).querySelector('.level-down-btn')).toBeNull();
    });
  });

  describe('level down', () => {
    it('shows dialog on click', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onLevelDownClick();

      expect(component.showLevelDownDialog()).toBe(true);
    });

    it('calls undoLevelUp on confirm', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onLevelDownConfirm();

      expect(mockCharacterSheetService.undoLevelUp).toHaveBeenCalledWith(1);
    });

    it('navigates after successful undo', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onLevelDownConfirm();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/character', 1]);
    });

    it('hides dialog on cancel', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onLevelDownClick();
      component.onLevelDownCancel();

      expect(component.showLevelDownDialog()).toBe(false);
    });
  });

  describe('martial stances', () => {
    function makeStanceFighterSheet(overrides: Partial<CharacterSheetResponse> = {}): CharacterSheetResponse {
      return makeSheetResponse({
        subclassCards: [
          { id: 100, name: 'Brawler Foundation', features: [{ name: 'Stance Fighter', description: '' }] },
        ],
        knownMartialStanceIds: [1, 2],
        ...overrides,
      });
    }

    function makeMartialArtistFoundationCard(id: number): SubclassCardResponse {
      return {
        id,
        name: 'Martial Artist Foundation',
        cardType: 'SUBCLASS',
        expansionId: 1,
        isOfficial: true,
        featureIds: [1],
        features: [{
          id: 1,
          name: 'Stance Fighter',
          description: '',
          featureType: 'PASSIVE',
          expansionId: 1,
          costTagIds: [],
          costTags: [],
        }],
        costTagIds: [],
        costTags: [],
        subclassPathId: 1,
        level: 'FOUNDATION',
        createdAt: '',
        lastModifiedAt: '',
      };
    }

    it('excludes the martial-stance tab for a character without Stance Fighter', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.visibleTabs().map(t => t.id)).not.toContain('martial-stance');
    });

    it('includes the martial-stance tab for a character with Stance Fighter', () => {
      createComponent('1', of(makeStanceFighterSheet()));
      fixture.detectChanges();

      expect(component.visibleTabs().map(t => t.id)).toContain('martial-stance');
    });

    it('loads the martial stance catalog when the tab is selected', () => {
      createComponent('1', of(makeStanceFighterSheet()));
      mockMartialStanceService.getAllMartialStances.mockReturnValue(of([
        { id: 1, name: 'Aggressive', tier: 1, expansionId: 1, isOfficial: true, createdAt: '', lastModifiedAt: '' },
        { id: 5, name: 'Relentless', tier: 2, expansionId: 1, isOfficial: true, createdAt: '', lastModifiedAt: '' },
      ]));
      fixture.detectChanges();

      component.onTabSelected('martial-stance');

      expect(component.martialStanceCards().length).toBe(2);
    });

    it('caps selectable stances at the tier for the level being leveled up to', () => {
      createComponent('1', of(makeStanceFighterSheet()));
      fixture.detectChanges();

      // default options: nextLevel 5 -> tier 3
      expect(component.martialStanceMaxTier()).toBe(3);
    });

    it('requires exactly 1 stance for a character that already has Stance Fighter', () => {
      createComponent('1', of(makeStanceFighterSheet()));
      fixture.detectChanges();

      expect(component.requiredMartialStanceCount()).toBe(1);
    });

    it('marks the step complete only when a stance is selected', () => {
      createComponent('1', of(makeStanceFighterSheet()));
      fixture.detectChanges();

      component.onMartialStanceSelected([9]);
      expect(component.completedSteps().has('martial-stance')).toBe(true);

      component.onMartialStanceSelected([]);
      expect(component.completedSteps().has('martial-stance')).toBe(false);
    });

    it('sends existing + new stance id in the follow-up PUT on submit', () => {
      createComponent('1', of(makeStanceFighterSheet({ knownMartialStanceIds: [1, 2] })));
      fixture.detectChanges();

      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onMartialStanceSelected([9]);

      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      expect(mockCharacterSheetService.updateCharacterSheet).toHaveBeenCalledWith(1, {
        knownMartialStanceIds: [1, 2, 9],
      });
    });

    it('clears stance picks when advancements change afterwards', () => {
      createComponent('1', of(makeStanceFighterSheet({ knownMartialStanceIds: [1, 2] })));
      fixture.detectChanges();

      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onMartialStanceSelected([9]);
      expect(component.completedSteps().has('martial-stance')).toBe(true);

      // Revisiting the advancements step can change how many stances are owed, so an earlier
      // pick must not survive as a stale "complete" flag.
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'BOOST_EVASION' }]);

      expect(component.completedSteps().has('martial-stance')).toBe(false);
      expect(component.selectedMartialStanceIds()).toEqual([]);
    });

    it('does not level up while a stance is still to be chosen', () => {
      createComponent('1', of(makeStanceFighterSheet({ knownMartialStanceIds: [1, 2] })));
      fixture.detectChanges();

      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onMartialStanceSelected([]);

      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      expect(mockCharacterSheetService.updateCharacterSheet).not.toHaveBeenCalled();
      expect(mockCharacterSheetService.levelUp).not.toHaveBeenCalled();
      expect(component.submitError()).toContain('Martial Stance');
    });

    it('does not send a follow-up PUT when the character has no Stance Fighter feature', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);

      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      expect(mockCharacterSheetService.updateCharacterSheet).not.toHaveBeenCalled();
    });

    describe('acquiring Stance Fighter via multiclass', () => {
      it('shows the martial-stance tab once a MULTICLASS advancement granting Stance Fighter is chosen, at level 5', () => {
        const subclassCards = new Map([[900, makeMartialArtistFoundationCard(900)]]);
        createComponent(
          '1',
          of(makeSheetResponse({ subclassCardIds: [100], subclassCards: [{ id: 100, name: 'Guardian Foundation' }] })),
          of(makeOptionsResponse({
            nextLevel: 5,
            availableAdvancements: [
              { type: 'MULTICLASS', description: 'Multiclass', cost: 2, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['UPGRADE_SUBCLASS'], unavailableReason: null },
            ],
          })),
          subclassCards,
        );
        fixture.detectChanges();

        expect(component.visibleTabs().map(t => t.id)).not.toContain('martial-stance');

        component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);

        expect(component.visibleTabs().map(t => t.id)).toContain('martial-stance');
      });

      it('requires exactly 2 stances and pins the tier to 1 -- even at level 5 (tierForLevel(5) is 3)', () => {
        const subclassCards = new Map([[900, makeMartialArtistFoundationCard(900)]]);
        createComponent(
          '1',
          of(makeSheetResponse({ subclassCardIds: [100], subclassCards: [{ id: 100, name: 'Guardian Foundation' }] })),
          of(makeOptionsResponse({ nextLevel: 5 })),
          subclassCards,
        );
        fixture.detectChanges();

        component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);

        expect(component.requiredMartialStanceCount()).toBe(2);
        expect(component.martialStanceMaxTier()).toBe(1);
      });

      it('does not detect acquisition for an unrelated multiclass subclass', () => {
        const unrelatedCard: SubclassCardResponse = { ...makeMartialArtistFoundationCard(901), features: [] };
        const subclassCards = new Map([[901, unrelatedCard]]);
        createComponent(
          '1',
          of(makeSheetResponse({ subclassCardIds: [100] })),
          of(makeOptionsResponse({ nextLevel: 5 })),
          subclassCards,
        );
        fixture.detectChanges();

        component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 901 }]);

        expect(component.acquiresMartialStancesThisLevelUp()).toBe(false);
        expect(component.visibleTabs().map(t => t.id)).not.toContain('martial-stance');
      });

      it('does not treat a character who already has Stance Fighter as newly acquiring it', () => {
        createComponent('1', of(makeStanceFighterSheet()));
        fixture.detectChanges();

        expect(component.acquiresMartialStancesThisLevelUp()).toBe(false);
        expect(component.requiredMartialStanceCount()).toBe(1);
      });

      it('sends both newly selected stance ids in the follow-up PUT, alongside any existing known ids', () => {
        const subclassCards = new Map([[900, makeMartialArtistFoundationCard(900)]]);
        createComponent(
          '1',
          of(makeSheetResponse({ subclassCardIds: [100], subclassCards: [{ id: 100, name: 'Guardian Foundation' }], knownMartialStanceIds: [42] })),
          of(makeOptionsResponse({ nextLevel: 5 })),
          subclassCards,
        );
        fixture.detectChanges();

        component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);
        component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
        component.onMartialStanceSelected([1, 2]);

        component.onExperienceDescriptionChanged('Defeated the dragon');
        component.onSubmit();

        expect(mockCharacterSheetService.updateCharacterSheet).toHaveBeenCalledWith(1, {
          knownMartialStanceIds: [42, 1, 2],
        });
      });

      it('marks the step complete only once both required stances are selected', () => {
        const subclassCards = new Map([[900, makeMartialArtistFoundationCard(900)]]);
        createComponent(
          '1',
          of(makeSheetResponse({ subclassCardIds: [100], subclassCards: [{ id: 100, name: 'Guardian Foundation' }] })),
          of(makeOptionsResponse({ nextLevel: 5 })),
          subclassCards,
        );
        fixture.detectChanges();
        component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);

        component.onMartialStanceSelected([1]);
        expect(component.completedSteps().has('martial-stance')).toBe(false);

        component.onMartialStanceSelected([1, 2]);
        expect(component.completedSteps().has('martial-stance')).toBe(true);
      });
    });
  });

  describe('companion tab', () => {
    it('excludes the companion tab by default (no companion feature acquired)', () => {
      createComponent('1');
      fixture.detectChanges();

      expect(component.visibleTabs().map(t => t.id)).not.toContain('companion');
    });

    it('includes the companion tab once a MULTICLASS advancement newly grants the Companion feature', () => {
      const subclassCards = new Map([[900, makeBeastboundCard(900, 'FOUNDATION')]]);
      createComponent(
        '1',
        of(makeSheetResponse({ subclassCardIds: [100] })),
        of(makeOptionsResponse({
          nextLevel: 5,
          availableAdvancements: [
            { type: 'MULTICLASS', description: 'Multiclass', cost: 2, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['UPGRADE_SUBCLASS'], unavailableReason: null },
          ],
        })),
        subclassCards,
      );
      fixture.detectChanges();

      expect(component.visibleTabs().map(t => t.id)).not.toContain('companion');

      component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);

      expect(component.visibleTabs().map(t => t.id)).toContain('companion');
    });

    it('does not offer the companion tab when the character already has an active companion', () => {
      const subclassCards = new Map([[900, makeBeastboundCard(900, 'FOUNDATION')]]);
      createComponent(
        '1',
        of(makeSheetResponse({ subclassCardIds: [100] })),
        of(makeOptionsResponse({ nextLevel: 5 })),
        subclassCards,
        [makeCompanionResponse()],
      );
      fixture.detectChanges();
      component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);

      expect(component.needsCompanionStep()).toBe(false);
      expect(component.visibleTabs().map(t => t.id)).not.toContain('companion');
    });

    it('marks the companion step complete once a restore selection is made, and clears it on "Change"', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onCompanionSelectionChanged({ mode: 'restore', companionId: 5, name: 'Rufus' });
      expect(component.completedSteps().has('companion')).toBe(true);

      component.onCompanionSelectionChanged(null);
      expect(component.completedSteps().has('companion')).toBe(false);
    });

    it('clears the companion selection when advancements change afterwards', () => {
      const subclassCards = new Map([[900, makeBeastboundCard(900, 'FOUNDATION')]]);
      createComponent(
        '1',
        of(makeSheetResponse({ subclassCardIds: [100] })),
        of(makeOptionsResponse({ nextLevel: 5 })),
        subclassCards,
      );
      fixture.detectChanges();
      component.onAdvancementsChanged([{ type: 'MULTICLASS', subclassCardId: 900, multiclassDomainId: 7 }]);
      component.onCompanionSelectionChanged({ mode: 'restore', companionId: 5, name: 'Rufus' });
      expect(component.completedSteps().has('companion')).toBe(true);

      component.onAdvancementsChanged([{ type: 'GAIN_HP' }]);

      expect(component.completedSteps().has('companion')).toBe(false);
      expect(component.companionSelection()).toBeNull();
    });
  });

  describe('training tabs and reactive picksAvailable', () => {
    it('adds one training tab per eligible companion from levelUpOptions().companionTraining', () => {
      createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse({
        companionTraining: [makeCompanionTraining({ companionId: 7, name: 'Rufus' })],
      })));
      fixture.detectChanges();

      expect(component.visibleTabs().map(t => t.id)).toContain('training-7');
    });

    it('defaults picksAvailable to the server baseline (1) with no qualifying advancement chosen', () => {
      createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse({
        companionTraining: [makeCompanionTraining({ companionId: 7, picksAvailable: 1 })],
      })));
      fixture.detectChanges();

      expect(component.picksAvailableFor(7)).toBe(1);
    });

    it('adds +1 to picksAvailable when the Beastbound SPECIALIZATION card ("Expert Training") is taken this level-up', () => {
      // Verified production data: Specialization carries "Expert Training" + "Battle-Bonded", not
      // "Companion" (that's Foundation-only) -- the bonus is detected by feature name, matching
      // the server, not by `card.level`.
      const subclassCards = new Map([[500, makeBeastboundCard(500, 'SPECIALIZATION', [
        { name: 'Expert Training', featureType: 'SUBCLASS' },
        { name: 'Battle-Bonded', featureType: 'SUBCLASS' },
      ])]]);
      createComponent(
        '1',
        of(makeSheetResponse()),
        of(makeOptionsResponse({
          nextLevel: 5,
          availableAdvancements: [
            { type: 'UPGRADE_SUBCLASS', description: 'Upgrade', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['MULTICLASS'], unavailableReason: null },
          ],
          companionTraining: [makeCompanionTraining({ companionId: 7, picksAvailable: 1 })],
        })),
        subclassCards,
      );
      fixture.detectChanges();

      component.onAdvancementsChanged([{ type: 'UPGRADE_SUBCLASS', subclassCardId: 500 }]);

      expect(component.picksAvailableFor(7)).toBe(2);
    });

    it('adds +2 to picksAvailable when the Beastbound MASTERY card ("Advanced Training") is taken this level-up', () => {
      const subclassCards = new Map([[500, makeBeastboundCard(500, 'MASTERY', [
        { name: 'Advanced Training', featureType: 'SUBCLASS' },
        { name: 'Loyal Friend', featureType: 'SUBCLASS' },
      ])]]);
      createComponent(
        '1',
        of(makeSheetResponse()),
        of(makeOptionsResponse({
          nextLevel: 5,
          availableAdvancements: [
            { type: 'UPGRADE_SUBCLASS', description: 'Upgrade', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['MULTICLASS'], unavailableReason: null },
          ],
          companionTraining: [makeCompanionTraining({ companionId: 7, picksAvailable: 1 })],
        })),
        subclassCards,
      );
      fixture.detectChanges();

      component.onAdvancementsChanged([{ type: 'UPGRADE_SUBCLASS', subclassCardId: 500 }]);

      expect(component.picksAvailableFor(7)).toBe(3);
    });

    it('marks a training tab complete once its picksAvailable budget is filled', () => {
      createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse({
        companionTraining: [makeCompanionTraining({ companionId: 7, picksAvailable: 1 })],
      })));
      fixture.detectChanges();

      component.onTrainingSelectionsChanged(7, [{ companionId: 7, option: 'AWARE' }]);

      expect(component.completedSteps().has('training-7')).toBe(true);
    });

    it('clears staged training picks and their completion flag when advancements change afterwards', () => {
      createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse({
        companionTraining: [makeCompanionTraining({ companionId: 7, picksAvailable: 1 })],
      })));
      fixture.detectChanges();

      component.onTrainingSelectionsChanged(7, [{ companionId: 7, option: 'AWARE' }]);
      expect(component.completedSteps().has('training-7')).toBe(true);

      component.onAdvancementsChanged([{ type: 'GAIN_HP' }]);

      expect(component.completedSteps().has('training-7')).toBe(false);
      expect(component.trainingSelectionsFor(7)).toEqual([]);
    });
  });

  describe('companion choices on the beta Review', () => {
    const scout = { id: 31, companionId: 7, description: 'Scout', modifier: 2 };
    const lightInTheDark = { id: 1, option: 'LIGHT_IN_THE_DARK' as const, acquiredAtLevel: 3 };

    function render(options: Partial<LevelUpOptionsResponse> = {}, sheet: Partial<CharacterSheetResponse> = {}): void {
      createComponent('1', of(makeSheetResponse(sheet)), of(makeOptionsResponse({
        companionTraining: [makeCompanionTraining({ companionId: 7, currentStats: makeCompanionResponse({ experiences: [scout] }) })],
        ...options,
      })));
      TestBed.inject(PreferencesService).setSheetLayout('beta');
      fixture.detectChanges();
    }

    function review(): string {
      component.onTabSelected('review');
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('app-level-up-review')!.textContent!.replace(/\s+/g, ' ');
    }

    it('names the Experience that Intelligent raises', () => {
      render();
      component.onTrainingSelectionsChanged(7, [{ companionId: 7, option: 'INTELLIGENT', targetExperienceId: 31 }]);

      expect(review()).toContain('Intelligent (Scout)');
    });

    it('leaves the classic Review label as it was', () => {
      render();
      TestBed.inject(PreferencesService).setSheetLayout('classic');
      component.onTrainingSelectionsChanged(7, [{ companionId: 7, option: 'INTELLIGENT', targetExperienceId: 31 }]);

      expect(component.companionReviewEntries()[0].trainingLabels).toEqual(['Intelligent']);
    });

    it('counts the Hope slot from Light in the Dark, on top of any the character already had', () => {
      render({}, { companionGrantedHopeSlots: 1 });
      component.onTrainingSelectionsChanged(7, [{ companionId: 7, option: 'LIGHT_IN_THE_DARK' }]);

      expect(component.preview()?.stats).toContainEqual({ label: 'Hope', before: 6, after: 7 });
    });

    it('counts the Hope slot a restored companion brings back', () => {
      render({ restorableCompanions: [makeCompanionResponse({ id: 5, name: 'Moss', trainings: [lightInTheDark] })] });
      component.onCompanionSelectionChanged({ mode: 'restore', companionId: 5, name: 'Moss' });

      expect(component.preview()?.stats).toContainEqual({ label: 'Hope', before: 5, after: 6 });
    });

    it('leaves Hope alone for training that changes only the companion', () => {
      render();
      component.onTrainingSelectionsChanged(7, [{ companionId: 7, option: 'AWARE' }]);

      expect(component.preview()?.stats.map(s => s.label)).not.toContain('Hope');
    });

    it('shows everything a new companion is created with', () => {
      render();
      component.onCompanionSelectionChanged({
        mode: 'create',
        draft: {
          payload: {
            characterSheetId: 1, name: 'Moss', description: 'A grey wolf', evasion: 11,
            attackName: 'Bite', attackRange: 'VERY_CLOSE', damageDice: 'D6', damageType: 'MAGIC', stressMax: 4,
          },
          experiences: [{ name: 'Tracker', modifier: 2 }, { name: 'Loyal', modifier: 2 }],
        },
      });
      const text = review();

      for (const part of ['Moss', 'A grey wolf', '11', 'Bite', 'd6 Magic, Very Close', '0 / 4', 'Tracker', 'Loyal', '+2']) {
        expect(text).toContain(part);
      }
    });
  });

  describe('companion experience grant (tier transitions only)', () => {
    it('requires a companion experience description before tier-achievements is complete', () => {
      createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse({
        tierTransition: true,
        companionTraining: [makeCompanionTraining({ companionId: 7, name: 'Rufus' })],
      })));
      fixture.detectChanges();

      component.onExperienceDescriptionChanged('Defeated the dragon');
      expect(component.completedSteps().has('tier-achievements')).toBe(false);

      component.onCompanionExperiencesChanged([{ companionId: 7, description: 'Learned to trust' }]);
      expect(component.completedSteps().has('tier-achievements')).toBe(true);
    });

    it('shows the saved companion experience again after switching steps', () => {
      createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse({
        companionTraining: [makeCompanionTraining({ companionId: 7, name: 'Rufus' })],
      })));
      fixture.detectChanges();
      component.onCompanionExperiencesChanged([{ companionId: 7, description: 'Learned to trust' }]);
      component.onTabSelected('review');
      fixture.detectChanges();
      component.onTabSelected('tier-achievements');
      fixture.detectChanges();

      const values = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('app-tier-achievements-step input'))
        .map(i => (i as HTMLInputElement).value);
      expect(values).toContain('Learned to trust');
    });

    it('does not require a companion experience on a non-tier-transition level-up', () => {
      createComponent('1', of(makeSheetResponse()), of(makeOptionsResponse({
        tierTransition: false,
        currentTier: 2,
        nextTier: 2,
        companionTraining: [makeCompanionTraining({ companionId: 7, name: 'Rufus' })],
      })));
      fixture.detectChanges();

      component.onExperienceDescriptionChanged('Defeated the dragon');
      expect(component.completedSteps().has('tier-achievements')).toBe(true);
      expect(component.companionExperienceTargets()).toEqual([]);
    });
  });

  describe('phase 0: companion creation on submit', () => {
    it('creates the companion before calling levelUp, and sends its id as newCompanionId', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onCompanionSelectionChanged({
        mode: 'create',
        draft: {
          payload: { characterSheetId: 1, name: 'Rufus', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
          experiences: [],
        },
      });

      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      expect(mockCompanionService.createCompanion).toHaveBeenCalledWith({
        characterSheetId: 1, name: 'Rufus', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6',
      });
      const submitted = mockCharacterSheetService.levelUp.mock.calls[0][1];
      expect(submitted.newCompanionId).toBe(999);
    });

    it('sends an existing restored companion id as newCompanionId without calling createCompanion', () => {
      createComponent('1');
      fixture.detectChanges();

      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onCompanionSelectionChanged({ mode: 'restore', companionId: 42, name: 'Rufus' });

      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();

      expect(mockCompanionService.createCompanion).not.toHaveBeenCalled();
      const submitted = mockCharacterSheetService.levelUp.mock.calls[0][1];
      expect(submitted.newCompanionId).toBe(42);
    });

    it('does not re-create the companion on retry after a later phase fails', () => {
      createComponent('1');
      // First submit: companion creation succeeds, but the level-up call itself fails.
      mockCharacterSheetService.levelUp.mockReturnValue(throwError(() => new Error('server error')));
      fixture.detectChanges();

      component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
      component.onCompanionSelectionChanged({
        mode: 'create',
        draft: {
          payload: { characterSheetId: 1, name: 'Rufus', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
          experiences: [],
        },
      });

      component.onExperienceDescriptionChanged('Defeated the dragon');
      component.onSubmit();
      expect(mockCompanionService.createCompanion).toHaveBeenCalledTimes(1);
      expect(component.submitError()).toBeTruthy();

      // Retry: the level-up call now succeeds. createCompanion must NOT be called again.
      mockCharacterSheetService.levelUp.mockReturnValue(of({ characterSheet: makeSheetResponse({ level: 5 }), advancementLogId: 1, appliedChanges: [] }));
      component.onSubmit();

      expect(mockCompanionService.createCompanion).toHaveBeenCalledTimes(1);
      const submitted = mockCharacterSheetService.levelUp.mock.calls[1][1];
      expect(submitted.newCompanionId).toBe(999);
    });

    describe('retrying after a failure', () => {
      const down = () => throwError(() => new Error('server error'));
      let failingExperiences: Set<string>;
      let sentExperiences: string[];

      function draftCompanion(name: string, experiences: string[], description?: string): void {
        component.onCompanionSelectionChanged({
          mode: 'create',
          draft: {
            payload: { characterSheetId: 1, name, description, attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
            experiences: experiences.map(e => ({ name: e, modifier: 2 })),
          },
        });
      }

      beforeEach(() => {
        createComponent('1');
        fixture.detectChanges();
        failingExperiences = new Set();
        sentExperiences = [];
        let nextId = 300;
        mockCharacterSheetService.createExperience.mockImplementation(({ description }: { description: string }) => defer(() => {
          sentExperiences.push(description);
          return failingExperiences.has(description) ? down() : of({ id: nextId++, description, modifier: 2 });
        }));
        component.onExperienceDescriptionChanged('Defeated the dragon');
        component.onAdvancementsChanged([{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }]);
        component.onDomainCardsSelected([{ id: 50, name: 'Test', description: '', cardType: 'domain', metadata: { domainId: 1, level: 1 } }]);
      });

      it('updates the created companion to match a draft edited after the level-up failed', () => {
        mockCharacterSheetService.levelUp.mockReturnValueOnce(down());
        draftCompanion('Ash', [], 'A grey wolf');
        component.onSubmit();

        draftCompanion('Birch', []);
        component.onSubmit();

        expect(mockCompanionService.createCompanion).toHaveBeenCalledTimes(1);
        expect(mockCompanionService.updateCompanion).toHaveBeenCalledExactlyOnceWith(999, {
          name: 'Birch', description: '', evasion: 10, attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6', stressMax: 3,
        });
        expect(mockCharacterSheetService.levelUp.mock.calls[1][1].newCompanionId).toBe(999);
      });

      it('does not level up when updating the companion fails', () => {
        mockCharacterSheetService.levelUp.mockReturnValueOnce(down());
        mockCompanionService.updateCompanion.mockReturnValueOnce(down());
        draftCompanion('Ash', []);
        component.onSubmit();
        draftCompanion('Birch', []);
        component.onSubmit();
        expect(mockCharacterSheetService.levelUp).toHaveBeenCalledTimes(1);

        component.onSubmit();

        expect(mockCompanionService.updateCompanion).toHaveBeenCalledTimes(2);
        expect(mockCharacterSheetService.levelUp).toHaveBeenCalledTimes(2);
      });

      it('leaves an unchanged companion and its Experiences alone', () => {
        mockCharacterSheetService.levelUp.mockReturnValueOnce(down());
        draftCompanion('Ash', ['Loyal', 'Brave']);
        component.onSubmit();
        component.onSubmit();

        expect(mockCompanionService.updateCompanion).not.toHaveBeenCalled();
        expect(sentExperiences).toEqual(['Loyal', 'Brave']);
      });

      it('saves only the Experiences still missing', () => {
        failingExperiences.add('Brave');
        draftCompanion('Ash', ['Loyal', 'Brave']);
        component.onSubmit();
        expect(mockCharacterSheetService.levelUp).not.toHaveBeenCalled();
        expect(component.submitError()).toContain('companion');

        failingExperiences.clear();
        component.onSubmit();

        expect(sentExperiences).toEqual(['Loyal', 'Brave', 'Brave']);
        expect(mockCharacterSheetService.levelUp).toHaveBeenCalledTimes(1);
      });

      it('saves a repeated Experience as many times as it was drafted', () => {
        mockCharacterSheetService.levelUp.mockReturnValueOnce(down());
        draftCompanion('Ash', ['Loyal']);
        component.onSubmit();
        draftCompanion('Ash', ['Loyal', 'Loyal']);
        component.onSubmit();

        expect(sentExperiences).toEqual(['Loyal', 'Loyal']);
        expect(mockCharacterSheetService.deleteExperience).not.toHaveBeenCalled();
      });

      it('replaces saved Experiences that a later edit removed', () => {
        failingExperiences.add('Brave');
        draftCompanion('Ash', ['Loyal', 'Swift', 'Brave']);
        component.onSubmit();

        draftCompanion('Birch', ['Swift', 'Fierce']);
        component.onSubmit();

        expect(mockCompanionService.createCompanion).toHaveBeenCalledTimes(1);
        expect(mockCompanionService.updateCompanion).toHaveBeenCalledTimes(1);
        expect(mockCharacterSheetService.deleteExperience).toHaveBeenCalledExactlyOnceWith(300);
        expect(sentExperiences).toEqual(['Loyal', 'Swift', 'Brave', 'Fierce']);
        expect(mockCharacterSheetService.levelUp).toHaveBeenCalledTimes(1);
      });

      it('carries on when an Experience to remove is already gone', () => {
        mockCharacterSheetService.levelUp.mockReturnValueOnce(down());
        mockCharacterSheetService.deleteExperience.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
        draftCompanion('Ash', ['Loyal']);
        component.onSubmit();

        draftCompanion('Ash', ['Fierce']);
        component.onSubmit();

        expect(sentExperiences).toEqual(['Loyal', 'Fierce']);
        expect(mockCharacterSheetService.levelUp).toHaveBeenCalledTimes(2);
      });

      it('does not level up when removing an Experience fails for any other reason', () => {
        mockCharacterSheetService.levelUp.mockReturnValueOnce(down());
        mockCharacterSheetService.deleteExperience.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        draftCompanion('Ash', ['Loyal']);
        component.onSubmit();

        draftCompanion('Ash', ['Fierce']);
        component.onSubmit();

        expect(sentExperiences).toEqual(['Loyal']);
        expect(mockCharacterSheetService.levelUp).toHaveBeenCalledTimes(1);
        expect(component.submitError()).toContain('companion');
      });

      it('does not repeat an Experience removal that already went through', () => {
        mockCharacterSheetService.levelUp.mockReturnValueOnce(down());
        draftCompanion('Ash', ['Loyal']);
        component.onSubmit();
        failingExperiences.add('Fierce');
        draftCompanion('Ash', ['Fierce']);
        component.onSubmit();

        failingExperiences.clear();
        component.onSubmit();

        expect(mockCharacterSheetService.deleteExperience).toHaveBeenCalledTimes(1);
        expect(mockCharacterSheetService.levelUp).toHaveBeenCalledTimes(2);
      });
    });
  });
});
