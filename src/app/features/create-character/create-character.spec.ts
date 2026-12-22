import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { HttpRequest, provideHttpClient } from '@angular/common/http';

import { Subject } from 'rxjs';

import { DomainService } from '../../shared/services/domain.service';
import { CreateCharacter } from './create-character';
import { CHARACTER_TABS, TabId } from './models/create-character.model';
import { ClassResponse } from '../../shared/models/class-api.model';
import { PaginatedResponse } from '../../shared/models/api.model';
import { SubclassCardResponse } from '../../shared/models/subclass-api.model';
import { AncestryCardResponse } from '../../shared/models/ancestry-api.model';
import { CommunityCardResponse } from '../../shared/models/community-api.model';
import { CardData } from '../../shared/components/daggerheart-card/daggerheart-card.model';
import { Experience } from '../../shared/models/experience.model';
import { STARTING_POTIONS } from './utils/starting-items.utils';
import { PreferencesService } from '../../core/services/preferences.service';
import { SubclassPathSelector } from '../../shared/components/subclass-path-selector/subclass-path-selector';
import { AncestrySelector, MixedAncestrySelection } from './components/ancestry-selector/ancestry-selector';
import { MartialStanceSelector } from './components/martial-stance-selector/martial-stance-selector';
import { WeaponSection } from './components/equipment-selector/components/weapon-section/weapon-section';
import { ArmorSection } from './components/equipment-selector/components/armor-section/armor-section';
import { EntitySelectionGrid } from '../../shared/components/entity-selection-grid/entity-selection-grid';
import { storeSheetLayout } from '../../shared/testing/sheet-layout.stub';

function buildClassResponse(overrides: Partial<ClassResponse> = {}): ClassResponse {
  return {
    id: 1,
    name: 'Warrior',
    description: 'A mighty fighter',
    startingEvasion: 8,
    startingHitPoints: 6,
    hopeFeatures: [],
    classFeatures: [],
    isOfficial: true,
    isPublic: true,
    createdAt: '2025-01-01T00:00:00Z',
    lastModifiedAt: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

function buildPaginatedResponse(classes: ClassResponse[]): PaginatedResponse<ClassResponse> {
  return {
    content: classes,
    currentPage: 0,
    pageSize: 100,
    totalElements: classes.length,
    totalPages: 1,
  };
}

const MOCK_CLASSES = [
  buildClassResponse({ id: 1, name: 'Warrior', description: 'Strong fighter' }),
  buildClassResponse({ id: 2, name: 'Ranger', description: 'Skilled archer' }),
  buildClassResponse({ id: 3, name: 'Wizard', description: 'Arcane caster' }),
];

function buildSubclassCardResponse(overrides: Partial<SubclassCardResponse> = {}): SubclassCardResponse {
  return {
    id: 100,
    name: 'Troubadour',
    description: 'Musical warrior',
    cardType: 'SUBCLASS',
    expansionId: 1,
    isOfficial: true,
    featureIds: [],
    features: [],
    costTagIds: [],
    costTags: [],
    subclassPathId: 10,
    level: 'FOUNDATION',
    createdAt: '2025-01-01T00:00:00Z',
    lastModifiedAt: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

const MOCK_SUBCLASSES = [
  buildSubclassCardResponse({ id: 100, name: 'Troubadour', subclassPathId: 10, level: 'FOUNDATION' }),
  buildSubclassCardResponse({ id: 101, name: 'Troubadour Spec', subclassPathId: 10, level: 'SPECIALIZATION' }),
  buildSubclassCardResponse({ id: 102, name: 'Troubadour Master', subclassPathId: 10, level: 'MASTERY' }),
  buildSubclassCardResponse({ id: 200, name: 'Wordsmith', subclassPathId: 20, level: 'FOUNDATION' }),
  buildSubclassCardResponse({ id: 201, name: 'Wordsmith Spec', subclassPathId: 20, level: 'SPECIALIZATION' }),
  buildSubclassCardResponse({ id: 202, name: 'Wordsmith Master', subclassPathId: 20, level: 'MASTERY' }),
];

function buildAncestryCardResponse(overrides: Partial<AncestryCardResponse> = {}): AncestryCardResponse {
  return {
    id: 300,
    name: 'Clank',
    description: 'Clanks are sentient mechanical beings',
    cardType: 'ANCESTRY',
    expansionId: 1,
    isOfficial: true,
    featureIds: [],
    features: [],
    costTagIds: [],
    costTags: [],
    createdAt: '2025-01-01T00:00:00Z',
    lastModifiedAt: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

const MOCK_ANCESTRIES = [
  buildAncestryCardResponse({ id: 300, name: 'Clank' }),
  buildAncestryCardResponse({ id: 301, name: 'Firbolg' }),
  buildAncestryCardResponse({ id: 302, name: 'Katari' }),
];

function buildCommunityCardResponse(overrides: Partial<CommunityCardResponse> = {}): CommunityCardResponse {
  return {
    id: 400,
    name: 'Highborne',
    description: 'A life of elegance and prestige',
    cardType: 'COMMUNITY',
    expansionId: 1,
    isOfficial: true,
    featureIds: [],
    features: [],
    costTagIds: [],
    costTags: [],
    createdAt: '2025-01-01T00:00:00Z',
    lastModifiedAt: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

const MOCK_COMMUNITIES = [
  buildCommunityCardResponse({ id: 400, name: 'Highborne' }),
  buildCommunityCardResponse({ id: 401, name: 'Orderborne' }),
  buildCommunityCardResponse({ id: 402, name: 'Wanderborne' }),
];

describe('CreateCharacter', () => {
  let component: CreateCharacter;
  let fixture: ComponentFixture<CreateCharacter>;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    // Most of this file asserts on the classic builder; beta is the default, so opt in explicitly.
    storeSheetLayout('classic');
    await TestBed.configureTestingModule({
      imports: [CreateCharacter],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    // No routes are registered here, so the real post-submit navigation would reject with
    // NG04002 after the test has already finished.
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(CreateCharacter);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpTesting.verify();
    // The beta-layout block below calls `setSheetLayout('beta')`, which PERSISTS to localStorage.
    // PreferencesService reads that store once, at construction, so a leaked 'beta' silently
    // reconfigures every later spec that renders a layout-sensitive component in the same worker --
    // `domain-card-step.spec.ts` renders zero `app-daggerheart-card` and fails ten assertions.
    // That is order- and worker-count-dependent, which is why it only ever failed in CI.
    localStorage.clear();
  });

  /** Answers the catalogue lookups for starting items, each with one exact match. */
  function flushStartingItems(): void {
    httpTesting.match(r => r.url.endsWith('/dh/loot') && r.method === 'GET').forEach((r, i) => {
      const items = [{ id: 900 + i, name: r.request.params.get('name') }];
      r.flush({ content: items, currentPage: 0, pageSize: 100, totalElements: 1, totalPages: 1 });
    });
  }

  function submit(): void {
    component.onSubmitCharacter();
    flushStartingItems();
  }

  function flushClassCards(classes: ClassResponse[] = MOCK_CLASSES): void {
    const req = httpTesting.expectOne(r => r.url.includes('/dh/classes'));
    req.flush(buildPaginatedResponse(classes));
    fixture.detectChanges();
  }

  function flushClassCardsError(): void {
    const req = httpTesting.expectOne(r => r.url.includes('/dh/classes'));
    req.flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();
  }

  function flushSubclassCards(subclasses: SubclassCardResponse[] = MOCK_SUBCLASSES): void {
    const req = httpTesting.expectOne(r => r.url.includes('/dh/cards/subclass'));
    req.flush({
      content: subclasses,
      currentPage: 0,
      pageSize: 20,
      totalElements: subclasses.length,
      totalPages: 1,
    });
    fixture.detectChanges();
  }

  function flushSubclassCardsError(): void {
    const req = httpTesting.expectOne(r => r.url.includes('/dh/cards/subclass'));
    req.flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();
  }

  function flushAncestryCards(ancestries: AncestryCardResponse[] = MOCK_ANCESTRIES): void {
    const req = httpTesting.expectOne(r => r.url.includes('/dh/cards/ancestry'));
    req.flush({
      content: ancestries,
      currentPage: 0,
      pageSize: 20,
      totalElements: ancestries.length,
      totalPages: 1,
    });
    fixture.detectChanges();
  }

  function flushAncestryCardsError(): void {
    const req = httpTesting.expectOne(r => r.url.includes('/dh/cards/ancestry'));
    req.flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();
  }

  function navigateToSubclassTab(): void {
    const card = component.classCards()[0];
    component.onCardClicked(card);
    component.onTabSelected('subclass');
    fixture.detectChanges();
  }

  function navigateToAncestryTab(): void {
    const card = component.classCards()[0];
    component.onCardClicked(card);
    component.onTabSelected('subclass');
    fixture.detectChanges();
    flushSubclassCards();

    const foundationCard = component.subclassCards().find(c => c.metadata?.['level'] === 'FOUNDATION')!;
    component.onCardClicked(foundationCard);
    component.onTabSelected('ancestry');
    fixture.detectChanges();
  }

  function flushCommunityCards(communities: CommunityCardResponse[] = MOCK_COMMUNITIES): void {
    const req = httpTesting.expectOne(r => r.url.includes('/dh/cards/community'));
    req.flush({
      content: communities,
      currentPage: 0,
      pageSize: 20,
      totalElements: communities.length,
      totalPages: 1,
    });
    fixture.detectChanges();
  }

  function flushCommunityCardsError(): void {
    const req = httpTesting.expectOne(r => r.url.includes('/dh/cards/community'));
    req.flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();
  }

  function navigateToCommunityTab(): void {
    const classCard = component.classCards()[0];
    component.onCardClicked(classCard);
    component.onTabSelected('subclass');
    fixture.detectChanges();
    flushSubclassCards();

    const foundationCard = component.subclassCards().find(c => c.metadata?.['level'] === 'FOUNDATION')!;
    component.onCardClicked(foundationCard);
    component.onTabSelected('ancestry');
    fixture.detectChanges();
    flushAncestryCards();

    const ancestryCard = component.ancestryCards()[0];
    component.onCardClicked(ancestryCard);
    component.onTabSelected('community');
    fixture.detectChanges();
  }

  it('should create', () => {
    fixture.detectChanges();
    flushClassCards();
    expect(component).toBeTruthy();
  });

  describe('Initial State', () => {
    it('should initialize with "class" as active tab', () => {
      fixture.detectChanges();
      flushClassCards();
      expect(component.activeTab()).toBe('class');
    });

    it('hides the bonuses, martial-stances, and companion tabs when no subclass is selected', () => {
      fixture.detectChanges();
      flushClassCards();
      const tabIds = component.tabs().map(t => t.id);
      expect(tabIds).not.toContain('bonuses');
      expect(tabIds).not.toContain('companion');
      expect(tabIds).toEqual(
        CHARACTER_TABS.filter(t => t.id !== 'bonuses' && t.id !== 'martial-stances' && t.id !== 'companion').map(t => t.id),
      );
    });
  });

  describe('Class Cards Loading', () => {
    it('should show skeleton while loading', () => {
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-skeleton')).toBeTruthy();
      expect(compiled.querySelector('app-daggerheart-card')).toBeFalsy();

      flushClassCards();
    });

    it('should show cards on successful fetch', () => {
      fixture.detectChanges();
      flushClassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-skeleton')).toBeFalsy();
      expect(compiled.querySelectorAll('app-daggerheart-card').length).toBe(3);
    });

    it('should show error on failed fetch', () => {
      fixture.detectChanges();
      flushClassCardsError();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-error')).toBeTruthy();
      expect(compiled.querySelector('app-card-skeleton')).toBeFalsy();
      expect(compiled.querySelector('app-daggerheart-card')).toBeFalsy();
    });

    it('should set classCards signal on success', () => {
      fixture.detectChanges();
      flushClassCards();

      expect(component.classCards().length).toBe(3);
      expect(component.classCardsLoading()).toBe(false);
      expect(component.classCardsError()).toBe(false);
    });

    it('should set error signal on failure', () => {
      fixture.detectChanges();
      flushClassCardsError();

      expect(component.classCardsError()).toBe(true);
      expect(component.classCardsLoading()).toBe(false);
    });
  });

  describe('Tab Navigation', () => {
    it('should change active tab when onTabSelected is called with a reachable tab', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];
      component.onCardClicked(card);
      component.onTabSelected('subclass');
      flushSubclassCards();

      expect(component.activeTab()).toBe('subclass');
    });

    it('should allow backward navigation to previous tabs', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];
      component.onCardClicked(card);
      component.onTabSelected('subclass');
      flushSubclassCards();
      expect(component.activeTab()).toBe('subclass');

      component.onTabSelected('class');
      expect(component.activeTab()).toBe('class');
    });
  });

  describe('Card Selection', () => {
    it('should toggle card selection when onCardClicked is called', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];

      component.onCardClicked(card);
      expect(component.selectedClassCard()?.id).toBe(card.id);

      component.onCardClicked(card);
      expect(component.selectedClassCard()).toBeUndefined();
    });

    it('should only allow one card to be selected at a time', () => {
      fixture.detectChanges();
      flushClassCards();

      const card1 = component.classCards()[0];
      const card2 = component.classCards()[1];

      component.onCardClicked(card1);
      expect(component.selectedClassCard()?.id).toBe(card1.id);

      component.onCardClicked(card2);
      expect(component.selectedClassCard()?.id).toBe(card2.id);
    });

    it('should store selected class card ID for subclass calls', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];
      component.onCardClicked(card);

      expect(component.characterSelections().class).toBe(card.name);
    });
  });

  describe('Step Completion', () => {
    it('should initialize with empty completedSteps set', () => {
      fixture.detectChanges();
      flushClassCards();
      expect(component.completedSteps().size).toBe(0);
    });

    it('should mark current step as complete when selecting a card', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];
      component.onCardClicked(card);

      expect(component.completedSteps().has('class')).toBe(true);
    });

    it('should invalidate current step when deselecting a card', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];

      component.onCardClicked(card);
      expect(component.completedSteps().has('class')).toBe(true);

      component.onCardClicked(card);
      expect(component.completedSteps().has('class')).toBe(false);
    });

    it('should invalidate all future steps when deselecting a card', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];

      component.onCardClicked(card);
      expect(component.completedSteps().has('class')).toBe(true);

      const updated = new Set(component.completedSteps());
      updated.add('subclass');
      updated.add('ancestry');
      component['completedStepsSignal'].set(updated);

      expect(component.completedSteps().has('subclass')).toBe(true);
      expect(component.completedSteps().has('ancestry')).toBe(true);

      component.onCardClicked(card);

      expect(component.completedSteps().has('class')).toBe(false);
      expect(component.completedSteps().has('subclass')).toBe(false);
      expect(component.completedSteps().has('ancestry')).toBe(false);
    });
  });

  describe('Navigation Gating', () => {
    it('should block forward navigation when current step is incomplete', () => {
      fixture.detectChanges();
      flushClassCards();

      expect(component.activeTab()).toBe('class');
      component.onTabSelected('subclass');
      expect(component.activeTab()).toBe('class');
    });

    it('should allow forward navigation when current step is complete', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];
      component.onCardClicked(card);
      expect(component.completedSteps().has('class')).toBe(true);

      component.onTabSelected('subclass');
      flushSubclassCards();
      expect(component.activeTab()).toBe('subclass');
    });

    it('should always allow backward navigation', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];
      component.onCardClicked(card);
      component.onTabSelected('subclass');
      flushSubclassCards();
      expect(component.activeTab()).toBe('subclass');

      component.onTabSelected('class');
      expect(component.activeTab()).toBe('class');
    });

    it('should allow forward navigation only to the next contiguous step', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];
      component.onCardClicked(card);

      component.onTabSelected('subclass');
      flushSubclassCards();
      expect(component.activeTab()).toBe('subclass');

      component.onTabSelected('ancestry');
      expect(component.activeTab()).toBe('subclass');
    });

    it('should allow navigation to current tab', () => {
      fixture.detectChanges();
      flushClassCards();

      expect(component.activeTab()).toBe('class');
      component.onTabSelected('class');
      expect(component.activeTab()).toBe('class');
    });
  });

  describe('Template Integration', () => {
    it('should render the step list', () => {
      fixture.detectChanges();
      flushClassCards();
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-step-nav')).toBeTruthy();
    });

    it('should render the CharacterForm component', () => {
      fixture.detectChanges();
      flushClassCards();
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-character-form')).toBeTruthy();
    });

    it('should have role="tabpanel" on tab content', () => {
      fixture.detectChanges();
      flushClassCards();
      const compiled = fixture.nativeElement as HTMLElement;
      const tabContent = compiled.querySelector('.tab-content');
      expect(tabContent?.getAttribute('role')).toBe('tabpanel');
    });

    it('should link tab panel to its tab via aria-labelledby', () => {
      fixture.detectChanges();
      flushClassCards();

      const card = component.classCards()[0];
      component.onCardClicked(card);
      component.onTabSelected('subclass');
      fixture.detectChanges();
      flushSubclassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      const tabContent = compiled.querySelector('.tab-content');
      expect(tabContent?.getAttribute('aria-labelledby')).toBe('tab-subclass');
      expect(tabContent?.id).toBe('panel-subclass');
    });

    it('should render trait selector on the traits tab', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      const communityCard = component.communityCards()[0];
      component.onCardClicked(communityCard);
      component.onTabSelected('traits');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-trait-selector')).toBeTruthy();
    });

    it('should render CardSelectionGrid on the class tab', () => {
      fixture.detectChanges();
      flushClassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-selection-grid')).toBeTruthy();
    });

    it('should render card components on the class tab after loading', () => {
      fixture.detectChanges();
      flushClassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      const cards = compiled.querySelectorAll('app-daggerheart-card');
      expect(cards.length).toBe(3);
    });
  });

  describe('Subclass Cards', () => {
    it('should show skeleton while loading subclass cards', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-skeleton')).toBeTruthy();

      flushSubclassCards();
    });

    it('should show cards on successful subclass fetch', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-skeleton')).toBeFalsy();
      expect(compiled.querySelectorAll('app-daggerheart-card').length).toBeGreaterThan(0);
    });

    it('should show error on failed subclass fetch', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCardsError();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-error')).toBeTruthy();
    });

    it('should send correct classId in subclass request', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();

      const req = httpTesting.expectOne(r => r.url.includes('/dh/cards/subclass'));
      expect(req.request.params.get('associatedClassId')).toBe('1');
      req.flush({ content: [], currentPage: 0, pageSize: 20, totalElements: 0, totalPages: 1 });
      fixture.detectChanges();
    });

    it('should render SubclassPathSelector component', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-subclass-path-selector')).toBeTruthy();
    });

    it('should show subclass domains, not the associated class name, in characterSelections', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards([
        buildSubclassCardResponse({
          id: 100,
          name: 'Troubadour',
          subclassPathId: 10,
          level: 'FOUNDATION',
          associatedClassName: 'Bard',
          domainNames: ['Grace', 'Codex'],
        }),
      ]);

      const foundationCard = component.subclassCards()[0];
      component.onCardClicked(foundationCard);

      expect(component.characterSelections().domains).toBe('Grace · Codex');
    });

    it('should clear subclass selection when different class selected', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards();

      const foundationCard = component.subclassCards().find(c => c.metadata?.['level'] === 'FOUNDATION')!;
      component.onCardClicked(foundationCard);
      expect(component.characterSelections().subclass).toBe('Troubadour');

      component.onTabSelected('class');
      fixture.detectChanges();

      const differentClass = component.classCards()[1];
      component.onCardClicked(differentClass);

      expect(component.characterSelections().subclass).toBeUndefined();
    });

    it('should pass subclass cards to SubclassPathSelector', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards();

      expect(component.subclassCards().length).toBe(6);
    });
  });

  describe('Ancestry Cards', () => {
    it('should load ancestry cards when ancestry tab is selected', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();
      flushAncestryCards();

      expect(component.ancestryCards().length).toBe(3);
      expect(component.ancestryCardsLoading()).toBe(false);
    });

    it('should not truncate the full catalog (24 ancestries: 18 core + 6 Hope & Fear)', () => {
      const fullCatalog = Array.from({ length: 24 }, (_, i) =>
        buildAncestryCardResponse({ id: 300 + i, name: `Ancestry ${i + 1}` }),
      );

      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();

      const req = httpTesting.expectOne(r => r.url.includes('/dh/cards/ancestry'));
      expect(req.request.params.get('size')).toBe('100');
      req.flush({
        content: fullCatalog,
        currentPage: 0,
        pageSize: 100,
        totalElements: fullCatalog.length,
        totalPages: 1,
      });
      fixture.detectChanges();

      expect(component.ancestryCards().length).toBe(24);
    });

    it('should show loading state while ancestry cards are loading', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();

      expect(component.ancestryCardsLoading()).toBe(true);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-skeleton')).toBeTruthy();

      flushAncestryCards();
    });

    it('should show error state when ancestry fetch fails', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();
      flushAncestryCardsError();

      expect(component.ancestryCardsError()).toBe(true);
      expect(component.ancestryCardsLoading()).toBe(false);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-error')).toBeTruthy();
    });

    it('should display ancestry cards on successful fetch', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();
      flushAncestryCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelectorAll('app-daggerheart-card').length).toBe(3);
    });

    it('should render CardSelectionGrid on ancestry tab', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();
      flushAncestryCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-selection-grid')).toBeTruthy();
    });

    it('should update selectedCards when ancestry card is clicked', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();
      flushAncestryCards();

      const ancestryCard = component.ancestryCards()[0];
      component.onCardClicked(ancestryCard);

      expect(component.selectedAncestryCard()?.id).toBe(ancestryCard.id);
      expect(component.characterSelections().ancestry).toBe('Clank');
    });

    it('should deselect ancestry when clicking selected card again', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();
      flushAncestryCards();

      const ancestryCard = component.ancestryCards()[0];
      component.onCardClicked(ancestryCard);
      expect(component.selectedAncestryCard()?.id).toBe(ancestryCard.id);

      component.onCardClicked(ancestryCard);
      expect(component.selectedAncestryCard()).toBeUndefined();
      expect(component.characterSelections().ancestry).toBeUndefined();
    });

    it('should not re-fetch if ancestry cards already loaded', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();
      flushAncestryCards();

      expect(component.ancestryCards().length).toBe(3);

      component.onTabSelected('class');
      fixture.detectChanges();

      component.onTabSelected('ancestry');
      fixture.detectChanges();

      httpTesting.expectNone(r => r.url.includes('/dh/cards/ancestry'));
    });
  });

  describe('Community Cards', () => {
    it('should load community cards when community tab is selected', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      expect(component.communityCards().length).toBe(3);
      expect(component.communityCardsLoading()).toBe(false);
    });

    it('should show loading state while community cards are loading', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();

      expect(component.communityCardsLoading()).toBe(true);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-skeleton')).toBeTruthy();

      flushCommunityCards();
    });

    it('should show error state when community fetch fails', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCardsError();

      expect(component.communityCardsError()).toBe(true);
      expect(component.communityCardsLoading()).toBe(false);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-error')).toBeTruthy();
    });

    it('should display community cards on successful fetch', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelectorAll('app-daggerheart-card').length).toBe(3);
    });

    it('should render CardSelectionGrid on community tab', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-selection-grid')).toBeTruthy();
    });

    it('should update selectedCards when community card is clicked', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      const communityCard = component.communityCards()[0];
      component.onCardClicked(communityCard);

      expect(component.selectedCommunityCard()?.id).toBe(communityCard.id);
      expect(component.characterSelections().community).toBe('Highborne');
    });

    it('should show selected community in characterSelections', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      const communityCard = component.communityCards()[1];
      component.onCardClicked(communityCard);

      expect(component.characterSelections().community).toBe('Orderborne');
    });

    it('should deselect community when clicking selected card again', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      const communityCard = component.communityCards()[0];
      component.onCardClicked(communityCard);
      expect(component.selectedCommunityCard()?.id).toBe(communityCard.id);

      component.onCardClicked(communityCard);
      expect(component.selectedCommunityCard()).toBeUndefined();
      expect(component.characterSelections().community).toBeUndefined();
    });

    it('should not re-fetch if community cards already loaded', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      expect(component.communityCards().length).toBe(3);

      component.onTabSelected('ancestry');
      fixture.detectChanges();

      component.onTabSelected('community');
      fixture.detectChanges();

      httpTesting.expectNone(r => r.url.includes('/dh/cards/community'));
    });
  });

  describe('Experiences', () => {
    it('should not mark experiences step complete with only one valid experience', () => {
      fixture.detectChanges();
      flushClassCards();

      component.onExperiencesChanged([
        { name: 'Blacksmith', modifier: 2 },
        { name: '', modifier: null },
      ]);

      expect(component.completedSteps().has('experiences')).toBe(false);
    });

    it('should mark experiences step complete once two valid experiences are provided', () => {
      fixture.detectChanges();
      flushClassCards();

      component.onExperiencesChanged([
        { name: 'Blacksmith', modifier: 2 },
        { name: 'Sailor', modifier: 2 },
      ]);

      expect(component.completedSteps().has('experiences')).toBe(true);
    });

    it('should not mark experiences step complete when no experience is fully filled', () => {
      fixture.detectChanges();
      flushClassCards();

      component.onExperiencesChanged([
        { name: 'Blacksmith', modifier: null },
        { name: '', modifier: null },
      ]);

      expect(component.completedSteps().has('experiences')).toBe(false);
    });

    it('tells the player that two experiences are needed', () => {
      fixture.detectChanges();
      flushClassCards();
      component.onExperiencesChanged([{ name: 'Blacksmith', modifier: 2 }, { name: '', modifier: null }]);

      component.activeTab.set('experiences');
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain('at least 2 Experiences to continue (1 of 2 done)');
    });

    it('should unmark experiences step when all experiences become incomplete', () => {
      fixture.detectChanges();
      flushClassCards();

      component.onExperiencesChanged([{ name: 'Blacksmith', modifier: 2 }, { name: 'Sailor', modifier: 2 }]);
      expect(component.completedSteps().has('experiences')).toBe(true);

      component.onExperiencesChanged([{ name: '', modifier: null }]);
      expect(component.completedSteps().has('experiences')).toBe(false);
    });

  });

  describe('Bonus Domain Card Selections', () => {
    function subclassWithBonus(id: number, name: string, bonus: number): SubclassCardResponse {
      return buildSubclassCardResponse({
        id,
        name,
        subclassPathId: 30 + id,
        level: 'FOUNDATION',
        features: [
          {
            id: id * 10,
            name: `${name} Feature`,
            description: 'grants bonus',
            featureType: 'PASSIVE',
            expansionId: 1,
            costTagIds: [],
            costTags: [],
            modifiers: [
              { target: 'BONUS_DOMAIN_CARD_SELECTIONS', operation: 'ADD', value: bonus },
            ],
          },
        ],
      });
    }

    function subclassWithoutBonus(id: number, name: string): SubclassCardResponse {
      return buildSubclassCardResponse({
        id,
        name,
        subclassPathId: 30 + id,
        level: 'FOUNDATION',
        features: [
          {
            id: id * 10,
            name: `${name} Feature`,
            description: 'no bonus',
            featureType: 'PASSIVE',
            expansionId: 1,
            costTagIds: [],
            costTags: [],
            modifiers: [],
          },
        ],
      });
    }

    function pickSubclass(subclasses: SubclassCardResponse[], targetId: number): void {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards(subclasses);
      const card = component.subclassCards().find(c => c.id === targetId)!;
      component.onCardClicked(card);
      fixture.detectChanges();
    }

    it('returns 3 max selections when subclass has BONUS_DOMAIN_CARD_SELECTIONS ADD 1', () => {
      pickSubclass([subclassWithBonus(500, 'BonusPath', 1)], 500);
      expect(component.bonusDomainCardSlots()).toBe(1);
      expect(component.domainCardMaxSelections()).toBe(3);
    });

    it('returns 2 max selections when subclass has no bonus modifier', () => {
      pickSubclass([subclassWithoutBonus(501, 'PlainPath')], 501);
      expect(component.bonusDomainCardSlots()).toBe(0);
      expect(component.domainCardMaxSelections()).toBe(2);
    });

    it('recomputes to 2 after switching from a bonus subclass to a non-bonus subclass', () => {
      const subs = [subclassWithBonus(502, 'BonusPath', 1), subclassWithoutBonus(503, 'PlainPath')];
      pickSubclass(subs, 502);
      expect(component.domainCardMaxSelections()).toBe(3);

      component.selectedDomainCards.set([
        { id: 9001, name: 'A', description: '', cardType: 'domain' },
        { id: 9002, name: 'B', description: '', cardType: 'domain' },
        { id: 9003, name: 'C', description: '', cardType: 'domain' },
      ]);
      component['completedStepsSignal'].set(new Set([...component.completedSteps(), 'domain-cards']));
      expect(component.completedSteps().has('domain-cards')).toBe(true);

      const plain = component.subclassCards().find(c => c.id === 503)!;
      component.onCardClicked(plain);
      fixture.detectChanges();

      expect(component.selectedDomainCards()).toEqual([]);
      expect(component.completedSteps().has('domain-cards')).toBe(false);
      expect(component.domainCardMaxSelections()).toBe(2);
    });

    it('marks domain-cards step complete only when selection count equals domainCardMaxSelections (2)', () => {
      pickSubclass([subclassWithoutBonus(504, 'PlainPath')], 504);

      const one: CardData[] = [{ id: 1, name: 'A', description: '', cardType: 'domain' }];
      const two: CardData[] = [
        { id: 1, name: 'A', description: '', cardType: 'domain' },
        { id: 2, name: 'B', description: '', cardType: 'domain' },
      ];

      component.onDomainCardsSelected(one);
      expect(component.completedSteps().has('domain-cards')).toBe(false);

      component.onDomainCardsSelected(two);
      expect(component.completedSteps().has('domain-cards')).toBe(true);
    });

    it('marks domain-cards step complete only when selection count equals domainCardMaxSelections (3)', () => {
      pickSubclass([subclassWithBonus(505, 'BonusPath', 1)], 505);

      const two: CardData[] = [
        { id: 1, name: 'A', description: '', cardType: 'domain' },
        { id: 2, name: 'B', description: '', cardType: 'domain' },
      ];
      const three: CardData[] = [
        ...two,
        { id: 3, name: 'C', description: '', cardType: 'domain' },
      ];

      component.onDomainCardsSelected(two);
      expect(component.completedSteps().has('domain-cards')).toBe(false);

      component.onDomainCardsSelected(three);
      expect(component.completedSteps().has('domain-cards')).toBe(true);
    });
  });

  describe('Experience Tab Render', () => {
    it('should render experience-selector on the experiences tab', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      const communityCard = component.communityCards()[0];
      component.onCardClicked(communityCard);

      component.onTabSelected('traits');
      fixture.detectChanges();

      // Manually complete traits
      const traitAssignments = {
        agility: 2,
        strength: 1,
        finesse: 1,
        instinct: 0,
        presence: 0,
        knowledge: -1,
      };
      component.onTraitsChanged(traitAssignments);

      component.onTabSelected('starting-weapon');
      component.onTabSelected('starting-armor');
      component.onStartingPotionSelected(STARTING_POTIONS[0]);
      component.onTabSelected('experiences');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-experience-selector')).toBeTruthy();
    });

    it('takes what is still missing from the step on screen, until the step completes', () => {
      fixture.detectChanges();
      flushClassCards();
      component.activeTab.set('experiences');
      fixture.detectChanges();
      expect(component.missingText()).toBe('Fill in at least 2 Experiences to continue (0 of 2 done).');

      const names = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('.exp-name');
      ['Blacksmith', 'Sailor'].forEach((name, i) => {
        names[i].value = name;
        names[i].dispatchEvent(new Event('input'));
      });
      fixture.detectChanges();

      expect(component.missingText()).toBeNull();
      expect(component.completedSteps().has('experiences')).toBe(true);
    });
  });

  describe('Martial Stances', () => {
    function buildStanceFighterSubclass(): SubclassCardResponse {
      return buildSubclassCardResponse({
        id: 500,
        name: 'Brawler',
        subclassPathId: 50,
        level: 'FOUNDATION',
        features: [{
          id: 9,
          name: 'Stance Fighter',
          description: 'Choose two martial stances from Tier 1.',
          featureType: 'PASSIVE',
          expansionId: 1,
          costTagIds: [],
          costTags: [],
        }],
      });
    }

    function selectStanceFighterSubclass(): void {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards([...MOCK_SUBCLASSES, buildStanceFighterSubclass()]);
      const stanceFighterCard = component.subclassCards().find(c => c.name === 'Brawler')!;
      component.onCardClicked(stanceFighterCard);
    }

    function flushMartialStances(): void {
      const req = httpTesting.expectOne(r => r.url.includes('/dh/martial-stances'));
      req.flush({
        content: [
          { id: 1, name: 'Aggressive Stance', tier: 1, expansionId: 1, isOfficial: true, createdAt: '', lastModifiedAt: '' },
          { id: 2, name: 'Defensive Stance', tier: 1, expansionId: 1, isOfficial: true, createdAt: '', lastModifiedAt: '' },
          { id: 5, name: 'Relentless Stance', tier: 2, expansionId: 1, isOfficial: true, createdAt: '', lastModifiedAt: '' },
        ],
        currentPage: 0,
        pageSize: 100,
        totalElements: 3,
        totalPages: 1,
      });
      fixture.detectChanges();
    }

    it('hides the martial-stances tab for a subclass without Stance Fighter', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards();

      const foundationCard = component.subclassCards().find(c => c.metadata?.['level'] === 'FOUNDATION')!;
      component.onCardClicked(foundationCard);

      expect(component.tabs().map(t => t.id)).not.toContain('martial-stances');
    });

    it('shows the martial-stances tab for a subclass with Stance Fighter', () => {
      selectStanceFighterSubclass();

      expect(component.tabs().map(t => t.id)).toContain('martial-stances');
    });

    it('loads only tier 1 stances as selectable when the tab is opened', () => {
      selectStanceFighterSubclass();
      component.onTabSelected('martial-stances');
      flushMartialStances();

      expect(component.martialStanceCards().length).toBe(3);
    });

    it('marks the step complete only with exactly 2 stances selected', () => {
      selectStanceFighterSubclass();
      component.onTabSelected('martial-stances');
      flushMartialStances();
      const [tier1a, tier1b, tier1c] = [
        { id: 1, name: 'Aggressive Stance', description: '', cardType: 'martialStance' as const, metadata: { tier: 1 } },
        { id: 2, name: 'Defensive Stance', description: '', cardType: 'martialStance' as const, metadata: { tier: 1 } },
        { id: 3, name: 'Evasive Stance', description: '', cardType: 'martialStance' as const, metadata: { tier: 1 } },
      ];

      component.onMartialStancesSelected([tier1a]);
      expect(component.completedSteps().has('martial-stances')).toBe(false);

      component.onMartialStancesSelected([tier1a, tier1b]);
      expect(component.completedSteps().has('martial-stances')).toBe(true);

      component.onMartialStancesSelected([tier1a, tier1b, tier1c]);
      expect(component.completedSteps().has('martial-stances')).toBe(false);
    });

    it('sends knownMartialStanceIds via a follow-up PUT after character creation', () => {
      selectStanceFighterSubclass();
      component.onTabSelected('martial-stances');
      flushMartialStances();
      component.onMartialStancesSelected([
        { id: 1, name: 'Aggressive Stance', description: '', cardType: 'martialStance', metadata: { tier: 1 } },
        { id: 2, name: 'Defensive Stance', description: '', cardType: 'martialStance', metadata: { tier: 1 } },
      ]);

      component.onTabSelected('ancestry');
      flushAncestryCards();
      const ancestryCard = component.ancestryCards()[0];
      component.onCardClicked(ancestryCard);

      component.onTabSelected('community');
      flushCommunityCards();
      const communityCard = component.communityCards()[0];
      component.onCardClicked(communityCard);

      component.onTraitsChanged({
        agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1,
      });

      submit();

      const createReq = httpTesting.expectOne(
        r => r.url.includes('/dh/character-sheets') && r.method === 'POST',
      );
      createReq.flush({ id: 42, name: '', level: 1 } as unknown as CardData & { id: number });

      const putReq = httpTesting.expectOne(
        r => r.url.includes('/dh/character-sheets/42') && r.method === 'PUT',
      );
      expect(putReq.request.body).toEqual({ knownMartialStanceIds: [1, 2] });
      putReq.flush({ id: 42, name: '', level: 1 } as unknown as CardData & { id: number });
    });
  });

  describe('Companion', () => {
    function buildBeastboundSubclass(): SubclassCardResponse {
      return buildSubclassCardResponse({
        id: 600,
        name: 'Beastbound',
        subclassPathId: 60,
        level: 'FOUNDATION',
        features: [{
          id: 20,
          name: 'Companion',
          description: 'You have an animal companion of your choice.',
          featureType: 'SUBCLASS',
          expansionId: 1,
          costTagIds: [],
          costTags: [],
        }],
      });
    }

    function selectBeastboundSubclass(): void {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards([...MOCK_SUBCLASSES, buildBeastboundSubclass()]);
      const card = component.subclassCards().find(c => c.name === 'Beastbound')!;
      component.onCardClicked(card);
    }

    const companionDraft = (attackName = 'Bite', experiences: Experience[] = [
      { name: 'Tracker', modifier: 2 },
      { name: 'Loyal Guardian', modifier: 2 },
    ]) => ({
      payload: {
        name: 'Rufus',
        description: undefined,
        evasion: 10,
        attackName,
        attackRange: 'MELEE' as const,
        damageDice: 'D6' as const,
        damageType: 'MAGIC' as const,
        stressMax: 3,
      },
      experiences,
    });

    /** Visiting the (skippable) companion tab completes it unless a companion is half-finished, so
     * later tabs stay reachable -- mirrors visiting starting-weapon/starting-armor. */
    function completeToReview(): void {
      component.onTabSelected('companion');

      component.onTabSelected('ancestry');
      flushAncestryCards();
      const ancestryCard = component.ancestryCards()[0];
      component.onCardClicked(ancestryCard);

      component.onTabSelected('community');
      flushCommunityCards();
      const communityCard = component.communityCards()[0];
      component.onCardClicked(communityCard);

      component.onTraitsChanged({
        agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1,
      });
    }

    it('hides the companion tab for a subclass without the Companion feature', () => {
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards();
      const foundationCard = component.subclassCards().find(c => c.metadata?.['level'] === 'FOUNDATION')!;
      component.onCardClicked(foundationCard);

      expect(component.tabs().map(t => t.id)).not.toContain('companion');
    });

    it('shows the companion tab for a subclass with the Companion feature', () => {
      selectBeastboundSubclass();

      expect(component.tabs().map(t => t.id)).toContain('companion');
    });

    it.each([
      ['no attack name', () => companionDraft('')],
      ['only one named Experience', () => companionDraft('Bite', [{ name: 'Tracker', modifier: 2 }, { name: '', modifier: 2 }])],
    ])('keeps the step open for a companion with %s, until it is finished or unticked', (_, unfinished) => {
      selectBeastboundSubclass();
      component.onTabSelected('companion');
      component.onCompanionDraftChanged(unfinished());

      expect(component.completedSteps().has('companion')).toBe(false);
      component.onTabSelected('ancestry');
      expect(component.activeTab()).toBe('companion');

      component.onCompanionDraftChanged(companionDraft());
      expect(component.completedSteps().has('companion')).toBe(true);

      component.onCompanionDraftChanged(unfinished());
      expect(component.completedSteps().has('companion')).toBe(false);

      component.onCompanionDraftChanged(null);
      expect(component.completedSteps().has('companion')).toBe(true);
      component.onTabSelected('ancestry');
      flushAncestryCards();
      expect(component.activeTab()).toBe('ancestry');
    });

    it('marks the companion step complete on visit when the player skips it', () => {
      selectBeastboundSubclass();

      component.onTabSelected('companion');

      expect(component.completedSteps().has('companion')).toBe(true);
      expect(component.companionDraft()).toBeNull();
    });

    it('clears the companion draft when a different subclass is selected', () => {
      selectBeastboundSubclass();
      component.onCompanionDraftChanged(companionDraft());
      expect(component.companionDraft()).not.toBeNull();

      component.onTabSelected('subclass');
      const differentSubclass = component.subclassCards().find(c => c.name === 'Troubadour')!;
      component.onCardClicked(differentSubclass);

      expect(component.companionDraft()).toBeNull();
    });

    it('creates the companion and its completed experiences after the sheet is created', () => {
      selectBeastboundSubclass();
      component.onCompanionDraftChanged(companionDraft());
      completeToReview();

      submit();

      const createReq = httpTesting.expectOne(r => r.url.includes('/dh/character-sheets') && r.method === 'POST');
      createReq.flush({ id: 55, name: '', level: 1 } as unknown as CardData & { id: number });

      const companionReq = httpTesting.expectOne(r => r.url.includes('/dh/companions') && r.method === 'POST');
      expect(companionReq.request.body).toEqual({
        characterSheetId: 55,
        name: 'Rufus',
        description: undefined,
        evasion: 10,
        attackName: 'Bite',
        attackRange: 'MELEE',
        damageDice: 'D6',
        damageType: 'MAGIC',
        stressMax: 3,
      });
      companionReq.flush({ id: 9, characterSheetId: 55 } as unknown as CardData & { id: number });

      // Both starting Experiences are sent, each fixed at +2 (core-01:1319).
      const expReqs = httpTesting.match(r => r.url.includes('/dh/experiences') && r.method === 'POST');
      expect(expReqs.length).toBe(2);
      expect(expReqs.map(r => r.request.body)).toEqual([
        { companionId: 9, description: 'Tracker', modifier: 2 },
        { companionId: 9, description: 'Loyal Guardian', modifier: 2 },
      ]);
      expReqs.forEach(r => r.flush({}));
    });

    it('does not create a companion when only one starting experience is named', () => {
      selectBeastboundSubclass();
      completeToReview();
      component.onCompanionDraftChanged(
        companionDraft('Bite', [{ name: 'Tracker', modifier: 2 }, { name: '', modifier: 2 }]),
      );

      submit();

      const createReq = httpTesting.expectOne(r => r.url.includes('/dh/character-sheets') && r.method === 'POST');
      createReq.flush({ id: 59, name: '', level: 1 } as unknown as CardData & { id: number });

      httpTesting.expectNone(r => r.url.includes('/dh/companions'));
    });

    it('does not create a companion when the draft is missing its required attack name', () => {
      selectBeastboundSubclass();
      completeToReview();
      component.onCompanionDraftChanged(companionDraft(''));

      submit();

      const createReq = httpTesting.expectOne(r => r.url.includes('/dh/character-sheets') && r.method === 'POST');
      createReq.flush({ id: 56, name: '', level: 1 } as unknown as CardData & { id: number });

      httpTesting.expectNone(r => r.url.includes('/dh/companions'));
    });

    it('does not create a companion when the step was skipped (no draft at all)', () => {
      selectBeastboundSubclass();
      completeToReview();

      submit();

      const createReq = httpTesting.expectOne(r => r.url.includes('/dh/character-sheets') && r.method === 'POST');
      createReq.flush({ id: 58, name: '', level: 1 } as unknown as CardData & { id: number });

      httpTesting.expectNone(r => r.url.includes('/dh/companions'));
    });
  });

  describe('Changing an earlier choice', () => {
    const card = (id: number, cardType: CardData['cardType'], metadata: Record<string, unknown> = {}): CardData =>
      ({ id, name: `${cardType} ${id}`, description: '', cardType, metadata });
    const modifierFeature = (target: string, value = 1) => ({
      id: 1, name: 'Feature', description: '', modifiers: [{ target, operation: 'ADD', value }],
    });

    const caster = card(10, 'subclass', { spellcastingTrait: { trait: 'KNOWLEDGE' }, domainNames: ['Codex'] });
    const nonCaster = card(11, 'subclass', { domainNames: ['Blade'] });
    const bonusAncestry = card(20, 'ancestry', { features: [modifierFeature('BONUS_EXPERIENCE_MODIFIER')] });
    const plainAncestry = card(21, 'ancestry');
    const mix: MixedAncestrySelection = {
      ancestry1: card(22, 'ancestry'),
      ancestry2: card(23, 'ancestry'),
      feature1: { id: 1, name: 'One', description: '' },
      feature2: { id: 2, name: 'Two', description: '' },
      expansionId: 1,
    };
    const experiences: Experience[] = [{ name: 'Sailor', modifier: 2 }, { name: 'Scholar', modifier: 2 }];
    const companionDraft = {
      payload: { name: 'Rufus', attackName: 'Bite', attackRange: 'MELEE' as const, damageDice: 'D6' as const },
      experiences,
    };
    const traits = { agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1 };

    function pick(tab: TabId, choice: CardData): void {
      component.activeTab.set(tab);
      component.onCardClicked(choice);
    }

    beforeEach(() => {
      fixture.detectChanges();
      flushClassCards();
      pick('class', card(1, 'class'));
      pick('subclass', caster);
    });

    it('forgets a mixed ancestry once a single ancestry is picked', () => {
      component.onMixedAncestrySelected(mix);

      pick('ancestry', plainAncestry);

      expect(component.mixedAncestrySelection()).toBeNull();
    });

    it('forgets a mixed ancestry when the class changes', () => {
      component.onMixedAncestrySelected(mix);

      pick('class', card(2, 'class'));

      expect(component.mixedAncestrySelection()).toBeNull();
    });

    it('takes back an ancestry Experience bonus when another ancestry is picked', () => {
      pick('ancestry', bonusAncestry);
      component.onExperiencesChanged(experiences);
      component.onExperienceBonusesChanged([1, 0]);

      pick('ancestry', plainAncestry);

      expect(component.effectiveExperiences().map(e => e.modifier)).toEqual([2, 2]);
      expect(component.completedSteps().has('bonuses')).toBe(false);
    });

    it('takes back an ancestry Experience bonus when a mixed ancestry is forged', () => {
      pick('ancestry', bonusAncestry);
      component.onExperiencesChanged(experiences);
      component.onExperienceBonusesChanged([1, 0]);

      component.onMixedAncestrySelected(mix);

      expect(component.experienceBonusAllocations()).toEqual([]);
    });

    it('asks for the Experience bonus again when an Experience is removed', () => {
      pick('ancestry', bonusAncestry);
      component.onExperiencesChanged([...experiences, { name: 'Smith', modifier: 2 }]);
      component.onExperienceBonusesChanged([0, 0, 1]);

      component.onExperiencesChanged(experiences);

      expect(component.experienceBonusAllocations()).toEqual([]);
      expect(component.completedSteps().has('bonuses')).toBe(false);
    });

    it('asks for the Experience bonus again when the boosted Experience loses its name', () => {
      pick('ancestry', bonusAncestry);
      component.onExperiencesChanged(experiences);
      component.onExperienceBonusesChanged([1, 0]);

      component.onExperiencesChanged([{ name: '', modifier: 2 }, experiences[1]]);

      expect(component.experienceBonusAllocations()).toEqual([]);
    });

    it('keeps the Experience bonus when an Experience is only renamed', () => {
      pick('ancestry', bonusAncestry);
      component.onExperiencesChanged(experiences);
      component.onExperienceBonusesChanged([1, 0]);

      component.onExperiencesChanged([{ name: 'Pirate', modifier: 2 }, experiences[1]]);

      expect(component.experienceBonusAllocations()).toEqual([1, 0]);
    });

    it('keeps the companion and martial stances when the ancestry is dropped', () => {
      const stances = [card(1, 'martialStance'), card(2, 'martialStance')];
      component.onCompanionDraftChanged(companionDraft);
      component.onMartialStancesSelected(stances);

      component.onAncestryDeselected();

      expect(component.companionDraft()).toEqual(companionDraft);
      expect(component.selectedMartialStances()).toEqual(stances);
      expect(component.completedSteps().has('martial-stances')).toBe(true);
    });

    it('keeps the companion and martial stances when the community is deselected', () => {
      const community = card(30, 'community');
      component.onCompanionDraftChanged(companionDraft);
      component.onMartialStancesSelected([card(1, 'martialStance'), card(2, 'martialStance')]);
      pick('community', community);

      pick('community', community);

      expect(component.companionDraft()).toEqual(companionDraft);
      expect(component.selectedMartialStances().length).toBe(2);
    });

    it('takes back an Experience bonus when the domain cards change', () => {
      const bonusCard = card(40, 'domain', { features: [modifierFeature('BONUS_EXPERIENCE_MODIFIER')] });
      component.onExperiencesChanged(experiences);
      component.onDomainCardsSelected([bonusCard, card(41, 'domain')]);
      component.onExperienceBonusesChanged([1, 0]);

      component.onDomainCardsSelected([card(41, 'domain')]);

      expect(component.experienceBonusAllocations()).toEqual([]);
      expect(component.completedSteps().has('bonuses')).toBe(false);
    });

    it('drops the domain cards when the class changes', () => {
      component.onDomainCardsSelected([card(40, 'domain'), card(41, 'domain')]);

      pick('class', card(2, 'class'));

      expect(component.selectedDomainCards()).toEqual([]);
      expect(component.completedSteps().has('domain-cards')).toBe(false);
    });

    it('drops the domain cards when the subclass is deselected', () => {
      component.onDomainCardsSelected([card(40, 'domain'), card(41, 'domain')]);

      pick('subclass', caster);

      expect(component.selectedDomainCards()).toEqual([]);
    });

    it('drops a magic weapon when the new subclass cannot cast spells', () => {
      component.onWeaponSelected({ primary: card(50, 'weapon', { damageType: 'MAGIC' }), secondary: null });

      pick('class', card(2, 'class'));
      pick('subclass', nonCaster);

      expect(component.selectedPrimaryWeapon()).toBeNull();
      expect(component.completedSteps().has('starting-weapon')).toBe(false);
    });

    it('drops only the secondary weapon when it is the one that needs a Spellcast trait', () => {
      const sword = card(51, 'weapon', { damageType: 'PHYSICAL' });
      component.onWeaponSelected({ primary: sword, secondary: card(52, 'weapon', { damageType: 'MAGIC' }) });

      pick('subclass', nonCaster);

      expect(component.selectedPrimaryWeapon()).toEqual(sword);
      expect(component.selectedSecondaryWeapon()).toBeNull();
    });

    it('keeps physical weapons when the new subclass cannot cast spells', () => {
      const sword = card(51, 'weapon', { damageType: 'PHYSICAL' });
      component.onWeaponSelected({ primary: sword, secondary: null });

      pick('subclass', nonCaster);

      expect(component.selectedPrimaryWeapon()).toEqual(sword);
      expect(component.completedSteps().has('starting-weapon')).toBe(true);
    });

    it('keeps a magic weapon when the new subclass can cast spells', () => {
      component.onWeaponSelected({ primary: card(50, 'weapon', { damageType: 'MAGIC' }), secondary: null });

      pick('subclass', card(12, 'subclass', { spellcastingTrait: { trait: 'PRESENCE' } }));

      expect(component.selectedPrimaryWeapon()?.id).toBe(50);
    });

    it('asks for a class item again when the class changes, keeping the potion', () => {
      pick('class', card(2, 'class', { startingClassItems: 'A red hat or a blue scarf' }));
      component.onStartingPotionSelected(STARTING_POTIONS[0]);
      expect(component.completedSteps().has('starting-armor')).toBe(false);
      component.onStartingClassItemSelected('A red hat');
      expect(component.completedSteps().has('starting-armor')).toBe(true);

      pick('class', card(3, 'class', { startingClassItems: 'A map or a compass' }));

      expect(component.startingClassItem()).toBeNull();
      expect(component.startingPotion()).toEqual(STARTING_POTIONS[0]);
      expect(component.completedSteps().has('starting-armor')).toBe(false);
    });

    it('ignores subclasses that arrive for a class no longer selected', () => {
      pick('class', card(1, 'class'));
      pick('class', card(1, 'class'));
      component.loadSubclassCards();
      const slow = httpTesting.expectOne(r => r.url.includes('/dh/cards/subclass'));
      pick('class', card(2, 'class'));
      component.loadSubclassCards();
      const current = httpTesting.expectOne(r => r.url.includes('/dh/cards/subclass'));
      const page = (id: number) => ({
        content: [buildSubclassCardResponse({ id })], currentPage: 0, pageSize: 20, totalElements: 1, totalPages: 1,
      });

      current.flush(page(200));
      slow.flush(page(100));

      expect(component.subclassCards().map(c => c.id)).toEqual([200]);
    });

    it.each([
      ['arrives late', (reply: TestRequest) => reply.flush({ content: [], currentPage: 0, pageSize: 20, totalElements: 0, totalPages: 0 })],
      ['fails late', (reply: TestRequest) => reply.flush('boom', { status: 500, statusText: 'Server Error' })],
    ])('shows the first class\'s subclasses again when another class\'s response %s', (_label, answer) => {
      component.loadSubclassCards();
      flushSubclassCards();
      pick('class', card(2, 'class'));
      component.loadSubclassCards();
      const abandoned = httpTesting.expectOne(r => r.url.includes('/dh/cards/subclass'));

      pick('class', card(1, 'class'));
      component.loadSubclassCards();
      answer(abandoned);

      expect(component.subclassCardsLoading()).toBe(false);
      expect(component.subclassCardsError()).toBe(false);
      expect(component.subclassCards().length).toBe(MOCK_SUBCLASSES.length);
    });

    it('shows the first class\'s subclasses again after another class\'s failed to load', () => {
      component.loadSubclassCards();
      flushSubclassCards();
      pick('class', card(2, 'class'));
      component.loadSubclassCards();
      flushSubclassCardsError();

      pick('class', card(1, 'class'));
      component.loadSubclassCards();

      expect(component.subclassCardsError()).toBe(false);
    });

    it('stops loading domain cards when the new subclass has no domains to load', () => {
      vi.spyOn(TestBed.inject(DomainService), 'getDomainCardsForNames').mockReturnValue(new Subject<CardData[]>());
      component.loadDomainCards();
      expect(component.domainCardsLoading()).toBe(true);

      pick('subclass', card(13, 'subclass'));
      component.loadDomainCards();

      expect(component.domainCardsLoading()).toBe(false);
    });

    it('ignores domain cards that arrive for a subclass no longer selected', () => {
      const replies: Subject<CardData[]>[] = [];
      vi.spyOn(TestBed.inject(DomainService), 'getDomainCardsForNames').mockImplementation(() => {
        replies.push(new Subject<CardData[]>());
        return replies[replies.length - 1];
      });
      component.loadDomainCards();
      pick('subclass', nonCaster);
      component.loadDomainCards();

      replies[1].next([card(61, 'domain')]);
      replies[0].next([card(60, 'domain')]);

      expect(component.domainCards().map(c => c.id)).toEqual([61]);
    });

    it('does not count visiting the items step as choosing the items', () => {
      ['community', 'ancestry'].forEach((tab, i) => pick(tab as TabId, card(70 + i, tab as 'community')));
      component.onTraitsChanged(traits);
      component.activeTab.set('starting-weapon');
      component.onTabSelected('starting-weapon');

      component.onTabSelected('starting-armor');

      expect(component.activeTab()).toBe('starting-armor');
      expect(component.completedSteps().has('starting-armor')).toBe(false);
    });

    it('lets the player choose items on screen and lists them on Review', () => {
      const el = fixture.nativeElement as HTMLElement;
      const choose = (text: string) =>
        [...el.querySelectorAll('label')].find(l => l.textContent?.includes(text))!.querySelector('input')!.click();
      pick('class', card(2, 'class', { startingClassItems: 'A red hat or a blue scarf' }));
      pick('subclass', nonCaster);
      pick('ancestry', plainAncestry);
      pick('community', card(30, 'community'));
      component.onTraitsChanged(traits);
      component.activeTab.set('starting-armor');
      fixture.detectChanges();
      httpTesting.expectOne(r => r.url.includes('/dh/armors')).flush({ content: [], currentPage: 0, pageSize: 20, totalElements: 0, totalPages: 1 });

      choose('Minor Stamina Potion');
      choose('A blue scarf');
      expect(component.completedSteps().has('starting-armor')).toBe(true);

      component.activeTab.set('review');
      fixture.detectChanges();
      const review = el.querySelector('app-review-section')!.textContent;
      ['Torch', 'Minor Stamina Potion', 'A blue scarf'].forEach(name => expect(review).toContain(name));
    });

    it('reopens the ancestry step while a forged mix is being changed', () => {
      const official = (id: number, ids: number[]): CardData => ({
        ...card(id, 'ancestry', { isOfficial: true }),
        features: ids.map(featureId => ({ id: featureId, name: `Feature ${featureId}`, description: '' })),
      });
      component.ancestryCards.set([official(22, [1, 2]), official(23, [3, 4])]);
      component.activeTab.set('ancestry');
      fixture.detectChanges();
      const selector = fixture.debugElement.query(By.directive(AncestrySelector)).componentInstance as AncestrySelector;
      selector.setMode('mixed');
      selector.onAncestriesSelected(component.ancestryCards());
      selector.proceedToFeatures();
      selector.toggleFeature(22, component.ancestryCards()[0].features![0]);
      selector.toggleFeature(23, component.ancestryCards()[1].features![1]);
      selector.confirmMixedSelection();
      fixture.detectChanges();
      expect(component.completedSteps().has('ancestry')).toBe(true);

      selector.toggleFeature(22, component.ancestryCards()[0].features![0]);

      expect(component.completedSteps().has('ancestry')).toBe(false);
      expect(component.mixedAncestrySelection()).toBeNull();
    });

    it('keeps the companion step open while its values are outside the allowed limits', () => {
      component.onCompanionDraftChanged({ ...companionDraft, hasInvalidValues: true });
      expect(component.completedSteps().has('companion')).toBe(false);

      component.activeTab.set('companion');
      component.onTabSelected('companion');
      expect(component.completedSteps().has('companion')).toBe(false);

      component.onCompanionDraftChanged(companionDraft);
      expect(component.completedSteps().has('companion')).toBe(true);
    });

    it('leaves traits and Experiences marked complete when their values survive', () => {
      component.onTraitsChanged(traits);
      component.onExperiencesChanged(experiences);

      pick('class', card(2, 'class'));
      component.onAncestryDeselected();

      expect(component.completedSteps().has('traits')).toBe(true);
      expect(component.completedSteps().has('experiences')).toBe(true);
    });
  });

  describe('Submission', () => {
    const experiences: Experience[] = [{ name: 'Sailor', modifier: 2 }, { name: 'Scholar', modifier: 2 }];
    const isSheetPost = (r: HttpRequest<unknown>) => r.url.includes('/dh/character-sheets') && r.method === 'POST';
    const isSheetPut = (r: HttpRequest<unknown>) => r.url.includes('/dh/character-sheets/42') && r.method === 'PUT';
    const isExperiencePost = (r: HttpRequest<unknown>) => r.url.includes('/dh/experiences');
    const isCompanionPost = (r: HttpRequest<unknown>) => r.url.includes('/dh/companions');
    const serverError = { status: 500, statusText: 'Server Error' };

    function prepare(classCard: Partial<CardData> = {}): void {
      fixture.detectChanges();
      flushClassCards();
      const base = { description: '', metadata: {} };
      component['selectedCards'].set({
        class: { ...base, id: 1, name: 'Warrior', cardType: 'class', ...classCard },
        subclass: { ...base, id: 2, name: 'Path', cardType: 'subclass' },
        ancestry: { ...base, id: 3, name: 'Human', cardType: 'ancestry' },
        community: { ...base, id: 4, name: 'Highborne', cardType: 'community' },
      });
      component.onTraitsChanged({ agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1 });
      component.onExperiencesChanged(experiences);
    }

    it('gives a character whose class grants the Favor economy its 3 starting Favor', () => {
      prepare({ name: 'Warlock', features: [{ name: "Patron's Pact", description: '' }] });

      submit();
      httpTesting.expectOne(isSheetPost).flush({ id: 42 });
      httpTesting.match(isExperiencePost).forEach(r => r.flush({}));

      const update = httpTesting.expectOne(isSheetPut);
      expect(update.request.body).toEqual({ favor: 3 });
      update.flush({ id: 42 });
    });

    it.each([
      ['Warlock', "Patron's Pact", true],
      ['Warrior', 'Attack of Opportunity', false],
    ])('on the beta Review of a %s, starting Favor is shown: %s', (name, feature, shown) => {
      prepare({ name, features: [{ name: feature, description: '' }] });
      TestBed.inject(PreferencesService).setSheetLayout('beta');
      component['activeTab'].set('review');
      fixture.detectChanges();

      const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('app-review-section .recap-row')];
      const favor = rows.find(row => row.querySelector('dt')?.textContent === 'Favor');
      expect(favor?.querySelector('dd')?.textContent?.trim()).toBe(shown ? '3' : undefined);
    });

    it('puts the standard items and both choices in the inventory', () => {
      prepare({ metadata: { startingClassItems: 'A red hat or a blue scarf' } });
      component.onStartingPotionSelected(STARTING_POTIONS[1]);
      component.onStartingClassItemSelected('A blue scarf');

      const lootIds: Record<string, number> = {
        'Torch': 11, '50 feet of rope': 12, 'Basic supplies': 13, 'Minor Stamina Potion': 14, 'A blue scarf': 15,
      };

      component.onSubmitCharacter();
      httpTesting.match(r => r.url.endsWith('/dh/loot')).forEach(r => {
        const name = r.request.params.get('name')!;
        r.flush({ content: [{ id: lootIds[name], name }], currentPage: 0, pageSize: 100, totalElements: 1, totalPages: 1 });
      });

      const request = httpTesting.expectOne(isSheetPost);
      expect(request.request.body.inventoryItems).toEqual([11, 12, 13, 14, 15].map(lootId => ({ lootId })));
    });

    it('does not create a starting item twice when another one has to be retried', () => {
      const isLootSearch = (r: HttpRequest<unknown>) => r.url.endsWith('/dh/loot') && r.method === 'GET';
      const isLootCreate = (r: HttpRequest<unknown>) => r.url.endsWith('/dh/loot/custom');
      const nothingFound = { content: [], currentPage: 0, pageSize: 100, totalElements: 0, totalPages: 0 };
      prepare();
      component.onSubmitCharacter();
      const [torch, rope, supplies] = httpTesting.match(isLootSearch);
      torch.flush(nothingFound);
      httpTesting.expectOne(isLootCreate).flush({ id: 71 });
      rope.flush('boom', serverError);
      supplies.flush(nothingFound);
      httpTesting.expectOne(isLootCreate).flush({ id: 73 });
      httpTesting.expectNone(isSheetPost);

      component.onSubmitCharacter();

      httpTesting.expectOne(isLootSearch).flush(nothingFound);
      httpTesting.expectOne(isLootCreate).flush({ id: 72 });
      const request = httpTesting.expectOne(isSheetPost);
      expect(request.request.body.inventoryItems).toEqual([{ lootId: 71 }, { lootId: 72 }, { lootId: 73 }]);
    });

    describe('after the sheet is created but a later save fails', () => {
      const el = () => fixture.nativeElement as HTMLElement;
      const nameInput = () => el().querySelector<HTMLInputElement>('#character-name')!;
      const tab = (id: TabId) => el().querySelector(`#tab-${id}`)!;

      function reviewAndSubmit(): void {
        component.activeTab.set('review');
        fixture.detectChanges();
        submit();
      }

      function failOneExperience(): void {
        prepare();
        reviewAndSubmit();
        httpTesting.expectOne(isSheetPost).flush({ id: 42 });
        const [saved, failing] = httpTesting.match(isExperiencePost);
        saved.flush({});
        failing.flush('boom', serverError);
        fixture.detectChanges();
      }

      it('holds the player on Review with every other step and the name disabled', () => {
        failOneExperience();

        component.onTabSelected('class');
        fixture.detectChanges();

        expect(component.activeTab()).toBe('review');
        expect(tab('class').getAttribute('aria-disabled')).toBe('true');
        expect(tab('review').getAttribute('aria-disabled')).toBe('false');
        expect(el().querySelector<HTMLButtonElement>('.arrow-prev')!.disabled).toBe(true);
        expect(nameInput().disabled).toBe(true);
      });

      it('names only what is still unsaved', () => {
        failOneExperience();

        const banner = el().querySelector('.submit-error-banner')!.textContent;
        expect(banner).toContain('was created');
        expect(banner).toContain('Scholar');
        expect(banner).not.toContain('Sailor');
      });

      it('offers to finish saving or to open the character', () => {
        failOneExperience();

        expect(el().querySelector('.submit-section button')!.textContent).toContain('Finish saving');
        expect(el().querySelector('.submit-section a')!.getAttribute('href')).toBe('/character/42');
      });

      it('finishes saving from the footer in beta, which replaces the button on the page', () => {
        TestBed.inject(PreferencesService).setSheetLayout('beta');
        failOneExperience();
        const button = el().querySelector<HTMLButtonElement>('.flow-footer__next')!;
        expect(button.textContent?.trim()).toBe('Finish saving');
        expect(el().querySelector('.submit-section button')).toBeNull();
        expect(el().querySelector('.submit-section a')).toBeTruthy();
        expect(el().querySelector<HTMLButtonElement>('.flow-footer__back')!.disabled).toBe(true);

        button.click();

        httpTesting.expectNone(isSheetPost);
        expect(httpTesting.match(isExperiencePost)).toHaveLength(1);
      });

      it.each(['', '   '])('asks for a name on Review in beta instead of sending %j to the server', (name) => {
        TestBed.inject(PreferencesService).setSheetLayout('beta');
        document.body.appendChild(fixture.nativeElement);
        prepare();
        component.activeTab.set('review');
        component.onCharacterNameChanged(name);
        fixture.detectChanges();
        const button = el().querySelector<HTMLButtonElement>('.flow-footer__next')!;
        button.click();
        httpTesting.expectNone(isSheetPost);
        expect(button.getAttribute('aria-disabled')).toBe('true');
        expect(el().querySelector('.flow-footer__missing')?.textContent).toBe('Give your character a name to create it.');

        el().querySelector<HTMLButtonElement>('.flow-footer__fix')!.click();
        expect(document.activeElement).toBe(nameInput());

        component.onCharacterNameChanged('Wren');
        fixture.detectChanges();
        expect(button.getAttribute('aria-disabled')).toBeNull();
      });

      it('leaves a blank name to the server in classic', () => {
        prepare();
        reviewAndSubmit();

        httpTesting.expectOne(isSheetPost).flush({ id: 42 });
        httpTesting.match(isExperiencePost).forEach(r => r.flush({}));
        expect(el().querySelector('app-flow-footer')).toBeNull();
      });

      it('brings the player to the message in beta, where the button is in the footer', () => {
        TestBed.inject(PreferencesService).setSheetLayout('beta');
        document.body.appendChild(fixture.nativeElement);
        failOneExperience();

        expect(document.activeElement).toBe(el().querySelector('.submit-error-banner'));
      });

      it('shows why a companion was rejected and still saves everything else', () => {
        prepare({ name: 'Warlock', features: [{ name: "Patron's Pact", description: '' }] });
        component.onCompanionDraftChanged({
          payload: { name: 'Rufus', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
          experiences: [{ name: 'Tracker', modifier: 2 }, { name: 'Guard', modifier: 2 }],
        });
        reviewAndSubmit();
        httpTesting.expectOne(isSheetPost).flush({ id: 42 });
        httpTesting.match(isExperiencePost).forEach(r => r.flush({}));
        httpTesting.expectOne(isCompanionPost).flush(
          { error: 'Validation Failed', fieldErrors: { name: 'Name is not allowed' } },
          { status: 400, statusText: 'Bad Request' },
        );
        httpTesting.expectOne(isSheetPut).flush({ id: 42 });
        fixture.detectChanges();

        const banner = el().querySelector('.submit-error-banner')!.textContent;
        expect(banner).toContain('Name is not allowed');
        expect(banner).toContain('Rufus');
        expect(banner).not.toContain('Favor');
      });

      it('does not repeat the starting Favor update on retry', () => {
        prepare({ name: 'Warlock', features: [{ name: "Patron's Pact", description: '' }] });
        submit();
        httpTesting.expectOne(isSheetPost).flush({ id: 42 });
        const [saved, failing] = httpTesting.match(isExperiencePost);
        saved.flush({});
        failing.flush('boom', serverError);
        httpTesting.expectOne(isSheetPut).flush({ id: 42 });

        submit();
        httpTesting.expectOne(isExperiencePost).flush({});

        httpTesting.expectNone(isSheetPut);
        expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/character', 42]);
      });

      it('locks the steps and ignores a second submit while saving', () => {
        prepare();
        reviewAndSubmit();
        fixture.detectChanges();

        component.onSubmitCharacter();
        component.onTabSelected('class');

        expect(component.activeTab()).toBe('review');
        expect(tab('class').getAttribute('aria-disabled')).toBe('true');
        expect(nameInput().disabled).toBe(true);
        httpTesting.expectOne(isSheetPost);
      });

      it('leaves everything editable when the sheet itself could not be created', () => {
        prepare();
        reviewAndSubmit();
        httpTesting.expectOne(isSheetPost).flush('boom', serverError);
        fixture.detectChanges();

        expect(nameInput().disabled).toBe(false);
        expect(el().querySelector('.submit-section a')).toBeNull();
        component.onTabSelected('class');
        expect(component.activeTab()).toBe('class');
      });
    });

    it('starts every chosen domain card active, bonus cards included', () => {
      prepare();
      component.onDomainCardsSelected([40, 41, 42].map(id => ({ id, name: `Card ${id}`, description: '', cardType: 'domain' })));

      submit();

      const request = httpTesting.expectOne(isSheetPost);
      expect(request.request.body.equippedDomainCardIds).toEqual([40, 41, 42]);
      expect(request.request.body.vaultDomainCardIds).toEqual([]);
    });

    it('sends no follow-up sheet update when there is nothing to add', () => {
      prepare();

      submit();
      httpTesting.expectOne(isSheetPost).flush({ id: 42 });
      httpTesting.match(isExperiencePost).forEach(r => r.flush({}));

      httpTesting.expectNone(isSheetPut);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/character', 42]);
    });

    it('retries only the Experience that failed, without creating a second character', () => {
      prepare();
      submit();
      httpTesting.expectOne(isSheetPost).flush({ id: 42 });
      const [failing, succeeding] = httpTesting.match(isExperiencePost);
      failing.flush('boom', serverError);
      succeeding.flush({});
      expect(component.submitError()?.message).toContain('was created');

      submit();

      httpTesting.expectNone(isSheetPost);
      const retry = httpTesting.expectOne(isExperiencePost);
      expect(retry.request.body).toEqual({ characterSheetId: 42, description: 'Sailor', modifier: 2 });
      retry.flush({});
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/character', 42]);
    });

    it('retries a failed companion Experience without creating a second companion', () => {
      prepare();
      component.onCompanionDraftChanged({
        payload: { name: 'Rufus', attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6' },
        experiences: [{ name: 'Tracker', modifier: 2 }, { name: 'Guard', modifier: 2 }],
      });
      submit();
      httpTesting.expectOne(isSheetPost).flush({ id: 42 });
      httpTesting.match(isExperiencePost).forEach(r => r.flush({}));
      httpTesting.expectOne(isCompanionPost).flush({ id: 9 });
      const [saved, failing] = httpTesting.match(isExperiencePost);
      saved.flush({});
      failing.flush('boom', serverError);

      submit();

      httpTesting.expectNone(isSheetPost);
      httpTesting.expectNone(isCompanionPost);
      const retry = httpTesting.expectOne(isExperiencePost);
      expect(retry.request.body).toEqual({ companionId: 9, description: 'Guard', modifier: 2 });
      retry.flush({});
    });

    it('does not create a mixed ancestry twice when the sheet itself has to be retried', () => {
      const isMixedPost = (r: HttpRequest<unknown>) => r.url.includes('/dh/cards/ancestry/mixed');
      prepare();
      component.onMixedAncestrySelected({
        ancestry1: { id: 22, name: 'Goblin', description: '', cardType: 'ancestry' },
        ancestry2: { id: 23, name: 'Orc', description: '', cardType: 'ancestry' },
        feature1: { id: 1, name: 'One', description: '' },
        feature2: { id: 2, name: 'Two', description: '' },
        expansionId: 1,
      });
      submit();
      httpTesting.expectOne(isMixedPost).flush(buildAncestryCardResponse({ id: 77 }));
      flushStartingItems();
      httpTesting.expectOne(isSheetPost).flush('boom', serverError);

      submit();

      httpTesting.expectNone(isMixedPost);
      const retry = httpTesting.expectOne(isSheetPost);
      expect(retry.request.body.ancestryCardIds).toEqual([77]);
      retry.flush({ id: 42 });
      httpTesting.match(isExperiencePost).forEach(r => r.flush({}));
    });
  });

  describe('Beta layout (sheetLayout "beta")', () => {
    function setBetaLayout(): void {
      TestBed.inject(PreferencesService).setSheetLayout('beta');
    }

    it('classic layout is unaffected -- CardSelectionGrid still renders on the class tab', () => {
      fixture.detectChanges();
      flushClassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-card-selection-grid')).toBeTruthy();
      expect(compiled.querySelector('app-entity-selection-grid')).toBeFalsy();
    });

    it('never puts the dark flow surface on the classic layout', () => {
      fixture.detectChanges();
      flushClassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.flow--sheet')).toBeNull();
      expect(compiled.querySelector('.page-shell--page')).toBeNull();
      expect(compiled.querySelector('.parchment-container')).toBeTruthy();
      expect(compiled.querySelector('.page-grain')).toBeTruthy();
    });

    it('puts the beta layout on the dark flow surface, without the parchment frame', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.create-character-container')?.classList.contains('flow--sheet')).toBe(true);
      expect(compiled.querySelector('.page-shell--page')).toBeTruthy();
      expect(compiled.querySelector('.parchment-container')).toBeNull();
      expect(compiled.querySelector('.page-grain')).toBeNull();
    });

    it('moves through the steps from the footer, saying what is missing', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      const compiled = fixture.nativeElement as HTMLElement;
      const next = compiled.querySelector<HTMLButtonElement>('.flow-footer__next')!;
      next.click();
      expect(component.activeTab()).toBe('class');
      expect(next.getAttribute('aria-disabled')).toBe('true');
      expect(compiled.querySelector('.flow-footer__missing')?.textContent).toBe('Choose a class to continue.');

      component.onCardClicked(component.classCards()[0]);
      fixture.detectChanges();
      next.click();
      fixture.detectChanges();
      flushSubclassCards();

      expect(component.activeTab()).toBe('subclass');
      compiled.querySelector<HTMLButtonElement>('.flow-footer__back')!.click();
      expect(component.activeTab()).toBe('class');
    });

    it('fills in the character header as choices are made', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      const header = () => (fixture.nativeElement as HTMLElement).querySelector('app-flow-header')!;
      expect(header().querySelector('#character-name')).toBeTruthy();
      expect(header().querySelectorAll('.shield--empty')).toHaveLength(3);

      component.onCardClicked(component.classCards()[0]);
      fixture.detectChanges();

      expect(header().querySelector('.sheet-class')?.textContent).toContain('Warrior');
      expect(header().querySelector('.shield__value')?.textContent?.trim()).toBe('8');
      expect(header().querySelectorAll('.shield--empty')).toHaveLength(1);
    });

    it('has no footer in classic, which keeps its arrows', () => {
      fixture.detectChanges();
      flushClassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-flow-footer')).toBeNull();
      expect(compiled.querySelector('.arrow-next')).toBeTruthy();
    });

    it('draws class cards dark by default, matching the page', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();

      const grid = (fixture.nativeElement as HTMLElement).querySelector('app-entity-selection-grid');
      expect(grid?.getAttribute('data-card-theme')).toBe('dark');
    });

    it('loads subclass cards behind the beta card skeleton', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-entity-skeleton')).toBeTruthy();
      expect(compiled.querySelector('app-card-skeleton')).toBeNull();

      flushSubclassCards();
    });

    it('renders EntitySelectionGrid instead of CardSelectionGrid on the class tab', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-entity-selection-grid')).toBeTruthy();
      expect(compiled.querySelector('app-card-selection-grid')).toBeFalsy();
    });

    it('renders EntitySelectionGrid instead of CardSelectionGrid on the community tab', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-entity-selection-grid')).toBeTruthy();
      expect(compiled.querySelector('app-card-selection-grid')).toBeFalsy();
    });

    it('passes cardFormat="beta" to SubclassPathSelector on the subclass tab', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards();

      const selector = fixture.debugElement.query(By.directive(SubclassPathSelector));
      expect(selector.componentInstance.cardFormat()).toBe('beta');
    });

    it('passes cardFormat="beta" to AncestrySelector on the ancestry tab', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      navigateToAncestryTab();
      flushAncestryCards();

      const selector = fixture.debugElement.query(By.directive(AncestrySelector));
      expect(selector.componentInstance.cardFormat()).toBe('beta');
    });

    it('passes cardFormat="beta" to MartialStanceSelector and renders tier 1 stances through EntitySelectionGrid', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      navigateToSubclassTab();
      flushSubclassCards([
        ...MOCK_SUBCLASSES,
        buildSubclassCardResponse({
          id: 700,
          name: 'Brawler',
          subclassPathId: 70,
          level: 'FOUNDATION',
          features: [{
            id: 9,
            name: 'Stance Fighter',
            description: 'Choose two martial stances from Tier 1.',
            featureType: 'PASSIVE',
            expansionId: 1,
            costTagIds: [],
            costTags: [],
          }],
        }),
      ]);
      const stanceFighterCard = component.subclassCards().find(c => c.name === 'Brawler')!;
      component.onCardClicked(stanceFighterCard);
      component.onTabSelected('martial-stances');

      const req = httpTesting.expectOne(r => r.url.includes('/dh/martial-stances'));
      req.flush({
        content: [{ id: 1, name: 'Aggressive Stance', tier: 1, expansionId: 1, isOfficial: true, createdAt: '', lastModifiedAt: '' }],
        currentPage: 0,
        pageSize: 100,
        totalElements: 1,
        totalPages: 1,
      });
      fixture.detectChanges();

      const selector = fixture.debugElement.query(By.directive(MartialStanceSelector));
      expect(selector.componentInstance.cardFormat()).toBe('beta');

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-entity-selection-grid')).toBeTruthy();
    });

    it('passes cardFormat="beta" to WeaponSection and ArmorSection', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      navigateToCommunityTab();
      flushCommunityCards();
      const communityCard = component.communityCards()[0];
      component.onCardClicked(communityCard);

      component.onTabSelected('traits');
      fixture.detectChanges();
      component.onTraitsChanged({
        agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1,
      });

      component.onTabSelected('starting-weapon');
      fixture.detectChanges();
      httpTesting.match(r => r.url.includes('/dh/weapons')).forEach(r =>
        r.flush({ content: [], currentPage: 0, pageSize: 20, totalElements: 0, totalPages: 1 }),
      );

      const weaponSection = fixture.debugElement.query(By.directive(WeaponSection));
      expect(weaponSection.componentInstance.cardFormat()).toBe('beta');

      component.onTabSelected('starting-armor');
      fixture.detectChanges();
      httpTesting.match(r => r.url.includes('/dh/armors')).forEach(r =>
        r.flush({ content: [], currentPage: 0, pageSize: 20, totalElements: 0, totalPages: 1 }),
      );

      const armorSection = fixture.debugElement.query(By.directive(ArmorSection));
      expect(armorSection.componentInstance.cardFormat()).toBe('beta');
    });

    it('renders EntitySelectionGrid instead of CardSelectionGrid on the domain-cards tab', () => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();

      // Direct signal manipulation, mirroring this file's other tests that reach into
      // `completedStepsSignal` -- domain-cards sits behind several gated tabs this test doesn't
      // otherwise care about, and only the beta/classic template branch is under test here.
      component.activeTab.set('domain-cards');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-entity-selection-grid')).toBeTruthy();
      expect(compiled.querySelector('app-card-selection-grid')).toBeFalsy();
    });

    it.each(['class', 'community', 'domain-cards'] as const)('draws the %s cards two across in beta', (step) => {
      setBetaLayout();
      fixture.detectChanges();
      flushClassCards();
      component.activeTab.set(step);
      fixture.detectChanges();

      // `isColumnCapped`, not `columns`: a leftover layout="wide" would win and undo the setting.
      const grid = fixture.debugElement.query(By.directive(EntitySelectionGrid));
      expect(grid.componentInstance.isColumnCapped()).toBe(true);
    });
  });
});
