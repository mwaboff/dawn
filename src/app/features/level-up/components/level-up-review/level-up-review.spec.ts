import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { DomainService } from '../../../../shared/services/domain.service';
import { SubclassService } from '../../../../shared/services/subclass.service';
import { SubclassCardResponse } from '../../../../shared/models/subclass-api.model';
import { Component, signal } from '@angular/core';

import { CompanionReviewEntry, LevelUpReview } from './level-up-review';
import { AdvancementChoice, TradeReviewPair, LevelUpOptionsResponse } from '../../models/level-up-api.model';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import { LevelUpPreview } from '../../utils/level-up-preview.utils';
import { computeVisibleTabs } from '../../utils/level-up-steps.utils';

function buildLevelUpOptions(overrides: Partial<LevelUpOptionsResponse> = {}): LevelUpOptionsResponse {
  return {
    currentLevel: 1,
    nextLevel: 2,
    currentTier: 1,
    nextTier: 1,
    tierTransition: false,
    availableAdvancements: [],
    domainCardLevelCap: 10,
    gainDomainCardLevelCap: 10,
    gainDomainCardLevelCaps: [10, 10],
    accessibleDomainIds: [1, 2],
    domainAccess: [{ domainId: 1, maxLevel: 10 }, { domainId: 2, maxLevel: 10 }],
    equippedDomainCardCount: 2,
    maxEquippedDomainCards: 5,
    ...overrides,
  };
}

function buildCardData(overrides: Partial<CardData> = {}): CardData {
  return {
    id: 42,
    name: 'Fireball',
    description: 'A blazing orb of flame',
    cardType: 'domain',
    ...overrides,
  };
}

@Component({
  template: `
    <app-level-up-review
      [levelUpOptions]="levelUpOptions()"
      [advancements]="advancements()"
      [newExperienceDescription]="newExperienceDescription()"
      [selectedDomainCards]="selectedDomainCards()"
      [equippedNewCardIds]="equippedNewCardIds()"
      [tradeDisplayPairs]="tradeDisplayPairs()"
      [companionReviews]="companionReviews()"
      [submitting]="submitting()"
      [submitError]="submitError()"
      (submitClicked)="onSubmitClicked()"
    />
  `,
  imports: [LevelUpReview],
})
class TestHost {
  levelUpOptions = signal<LevelUpOptionsResponse>(buildLevelUpOptions());
  advancements = signal<AdvancementChoice[]>([]);
  newExperienceDescription = signal('');
  selectedDomainCards = signal<CardData[]>([]);
  equippedNewCardIds = signal<number[]>([]);
  tradeDisplayPairs = signal<TradeReviewPair[]>([]);
  companionReviews = signal<CompanionReviewEntry[]>([]);
  submitting = signal(false);
  submitError = signal<string | null>(null);
  submitClickedCount = 0;

  onSubmitClicked(): void {
    this.submitClickedCount++;
  }
}

const SUBCLASS_CARDS: Record<number, Partial<SubclassCardResponse>> = {
  101: { id: 101, name: 'Troubadour', level: 'SPECIALIZATION', associatedClassName: 'Bard' },
  200: { id: 200, name: 'Warden of Renewal', level: 'FOUNDATION', associatedClassName: 'Druid' },
};

describe('LevelUpReview', () => {
  let hostFixture: ComponentFixture<TestHost>;
  let host: TestHost;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        { provide: SubclassService, useValue: { getCachedCardResponseById: (id: number) => SUBCLASS_CARDS[id] } },
        { provide: DomainService, useValue: { getDomainOptions: () => of([{ id: 4, label: 'Arcana' }]) } },
      ],
    }).compileComponents();

    hostFixture = TestBed.createComponent(TestHost);
    host = hostFixture.componentInstance;
    hostFixture.detectChanges();
  });

  it('should create', () => {
    const el = hostFixture.nativeElement.querySelector('app-level-up-review');
    expect(el).toBeTruthy();
  });

  it('should render level transition info', () => {
    host.levelUpOptions.set(buildLevelUpOptions({ currentLevel: 3, nextLevel: 4 }));
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const subtitle = compiled.querySelector('.review-banner__subtitle');

    expect(subtitle?.textContent).toContain('Level 3');
    expect(subtitle?.textContent).toContain('Level 4');
  });

  it('should render tier transition info when tierTransition is true', () => {
    host.levelUpOptions.set(buildLevelUpOptions({
      currentLevel: 4,
      nextLevel: 5,
      currentTier: 1,
      nextTier: 2,
      tierTransition: true,
    }));
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const tier = compiled.querySelector('.review-banner__tier');

    expect(tier).toBeTruthy();
    expect(tier?.textContent).toContain('Tier 1');
    expect(tier?.textContent).toContain('Tier 2');
  });

  it('should not render tier info when tierTransition is false', () => {
    host.levelUpOptions.set(buildLevelUpOptions({ tierTransition: false }));
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const tier = compiled.querySelector('.review-banner__tier');
    expect(tier).toBeNull();
  });

  it('should render tier achievements section for tier transition', () => {
    host.levelUpOptions.set(buildLevelUpOptions({ tierTransition: true }));
    host.newExperienceDescription.set('Defeated the dragon');
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const sectionTitles = compiled.querySelectorAll('.review-section__title');
    const titlesText = Array.from(sectionTitles).map(t => t.textContent?.trim());

    expect(titlesText).toContain('Tier Achievements');

    const items = compiled.querySelectorAll('.review-item__value');
    const itemsText = Array.from(items).map(i => i.textContent?.trim());
    expect(itemsText.some(t => t?.includes('Defeated the dragon'))).toBe(true);
    expect(itemsText.some(t => t?.includes('+1'))).toBe(true);
  });

  it('should not render tier achievements section when not a tier transition', () => {
    host.levelUpOptions.set(buildLevelUpOptions({ tierTransition: false }));
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const sectionTitles = compiled.querySelectorAll('.review-section__title');
    const titlesText = Array.from(sectionTitles).map(t => t.textContent?.trim());

    expect(titlesText).not.toContain('Tier Achievements');
  });

  it('should render advancement summaries', () => {
    host.advancements.set([
      { type: 'GAIN_HP' },
      { type: 'BOOST_TRAITS', traits: ['AGILITY', 'STRENGTH'] },
    ]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const items = compiled.querySelectorAll('.review-item');
    const allText = Array.from(items).map(i => i.textContent);

    expect(allText.some(t => t?.includes('+1 Hit Points'))).toBe(true);
    expect(allText.some(t => t?.includes('Boost Traits'))).toBe(true);
    expect(allText.some(t => t?.includes('AGILITY, STRENGTH'))).toBe(true);
  });

  it('should render a friendly label for the combo die advancement', () => {
    host.advancements.set([{ type: 'UPGRADE_COMBO_DIE' }]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const allText = Array.from(compiled.querySelectorAll('.review-item')).map(i => i.textContent);

    expect(allText.some(t => t?.includes('Upgrade Combo Die'))).toBe(true);
  });

  it('should name the subclass card taken as an upgrade', () => {
    host.advancements.set([{ type: 'UPGRADE_SUBCLASS', subclassCardId: 101 }]);
    hostFixture.detectChanges();

    expect((hostFixture.nativeElement as HTMLElement).textContent).toContain('Troubadour Specialization');
  });

  it('should name the class, card and domain of a multiclass', () => {
    const fixture = TestBed.createComponent(TestHost);
    fixture.componentInstance.advancements.set([{ type: 'MULTICLASS', subclassCardId: 200, multiclassDomainId: 4 }]);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Druid, Warden of Renewal, Arcana domain');
  });

  it('should render domain card name', () => {
    host.selectedDomainCards.set([buildCardData({ name: 'Fireball' })]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const items = compiled.querySelectorAll('.review-item__value');
    const texts = Array.from(items).map(i => i.textContent?.trim());

    expect(texts.some(t => t?.includes('Fireball'))).toBe(true);
  });

  it('should show (none selected) when no domain card is selected', () => {
    host.selectedDomainCards.set([]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const items = compiled.querySelectorAll('.review-item__value');
    const texts = Array.from(items).map(i => i.textContent?.trim());

    expect(texts.some(t => t?.includes('(none selected)'))).toBe(true);
  });

  it('should show Equipped badge for a new card being equipped', () => {
    host.selectedDomainCards.set([buildCardData()]);
    host.equippedNewCardIds.set([42]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const badge = compiled.querySelector('.review-item__badge');

    expect(badge).toBeTruthy();
    expect(badge?.textContent?.trim()).toBe('Equipped');
  });

  it('should show Vault badge when new cards are not equipped', () => {
    host.selectedDomainCards.set([buildCardData()]);
    host.equippedNewCardIds.set([]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const badge = compiled.querySelector('.review-item__badge');
    expect(badge?.textContent?.trim()).toBe('Vault');
  });

  it('should render trades section when trades are provided', () => {
    host.tradeDisplayPairs.set([
      { gaveUpName: 'Flame Strike', receivedName: 'Lightning Bolt', receivedEquipped: true },
    ]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const sectionTitles = compiled.querySelectorAll('.review-section__title');
    const titlesText = Array.from(sectionTitles).map(t => t.textContent?.trim());

    expect(titlesText).toContain('Domain Card Trades');

    const labels = compiled.querySelectorAll('.review-item--trade .review-item__label');
    const values = compiled.querySelectorAll('.review-item--trade .review-item__value');
    expect(labels[0]?.textContent?.trim()).toBe('Flame Strike');
    expect(values[0]?.textContent?.trim()).toBe('Lightning Bolt Equipped');
  });

  it('should render a section per companion with its status, experience, and training picks', () => {
    host.companionReviews.set([
      { companionId: 7, name: 'Rufus', statusLabel: 'Creating new', trainingLabels: [], experienceDescription: undefined },
      { companionId: 9, name: 'Whiskers', trainingLabels: ['Aware', 'Vicious (Damage Die)'], experienceDescription: 'Learned to trust' },
    ]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const sectionTitles = Array.from(compiled.querySelectorAll('.review-section__title')).map(t => t.textContent?.trim());
    expect(sectionTitles).toContain('Rufus');
    expect(sectionTitles).toContain('Whiskers');

    const allText = compiled.textContent ?? '';
    expect(allText).toContain('Creating new');
    expect(allText).toContain('Aware');
    expect(allText).toContain('Vicious (Damage Die)');
    expect(allText).toContain('Learned to trust');
  });

  it('should not render any companion sections when companionReviews is empty', () => {
    host.companionReviews.set([]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const sectionTitles = Array.from(compiled.querySelectorAll('.review-section__title')).map(t => t.textContent?.trim());
    expect(sectionTitles).not.toContain('Rufus');
  });

  it('should not render trades section when trades are empty', () => {
    host.tradeDisplayPairs.set([]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const sectionTitles = compiled.querySelectorAll('.review-section__title');
    const titlesText = Array.from(sectionTitles).map(t => t.textContent?.trim());

    expect(titlesText).not.toContain('Domain Card Trades');
  });

  it('should emit submitClicked when submit button is clicked', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const btn = compiled.querySelector('.btn--primary') as HTMLButtonElement;

    btn.click();
    expect(host.submitClickedCount).toBe(1);
  });

  it('should not emit submitClicked when submitting', () => {
    host.submitting.set(true);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const btn = compiled.querySelector('.btn--primary') as HTMLButtonElement;

    btn.click();
    expect(host.submitClickedCount).toBe(0);
  });

  it('should disable submit button when submitting', () => {
    host.submitting.set(true);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const btn = compiled.querySelector('.btn--primary') as HTMLButtonElement;

    expect(btn.disabled).toBe(true);
  });

  it('should show "Leveling Up..." text when submitting', () => {
    host.submitting.set(true);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const btn = compiled.querySelector('.btn--primary');

    expect(btn?.textContent?.trim()).toBe('Leveling Up...');
  });

  it('should show "Level Up!" text when not submitting', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const btn = compiled.querySelector('.btn--primary');

    expect(btn?.textContent?.trim()).toBe('Level Up!');
  });

  it('should display error message when submitError is set', () => {
    host.submitError.set('Something went wrong');
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const error = compiled.querySelector('.review-error');

    expect(error).toBeTruthy();
    expect(error?.textContent?.trim()).toBe('Something went wrong');
    expect(error?.getAttribute('role')).toBe('alert');
  });

  it('should not display error message when submitError is null', () => {
    host.submitError.set(null);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const error = compiled.querySelector('.review-error');
    expect(error).toBeNull();
  });

  it('should stay on the classic layout, with no Edit links, unless told otherwise', () => {
    const el = hostFixture.nativeElement as HTMLElement;
    expect(el.querySelector('.review-banner')).toBeTruthy();
    expect(el.querySelector('app-review-panel')).toBeNull();
  });
});

describe('LevelUpReview in beta', () => {
  let fixture: ComponentFixture<LevelUpReview>;

  function preview(overrides: Partial<LevelUpPreview> = {}, armorRestricted = false): LevelUpPreview {
    return {
      before: { experiences: [{ id: 5, description: 'Sailor', modifier: 2 }] } as CharacterSheetView,
      after: { armorRestricted } as CharacterSheetView,
      stats: [{ label: 'Severe Threshold', before: 8, after: 10 }],
      traits: [],
      experiences: [],
      ...overrides,
    };
  }

  function render(inputs: Record<string, unknown> = {}): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: SubclassService, useValue: { getCachedCardResponseById: (id: number) => SUBCLASS_CARDS[id] } },
        { provide: DomainService, useValue: { getDomainOptions: () => of([{ id: 4, label: 'Arcana' }]) } },
      ],
    });
    fixture = TestBed.createComponent(LevelUpReview);
    const all = {
      cardFormat: 'beta', showSubmit: false, levelUpOptions: buildLevelUpOptions(), advancements: [],
      selectedDomainCards: [buildCardData()], preview: preview(), ...inputs,
    };
    Object.entries(all).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
  }

  /** The text a reader sees, with a space between neighbouring elements. */
  function text(node: Element): string {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    while (walker.nextNode()) parts.push(walker.currentNode.textContent!.replace(/\s+/g, ' ').trim());
    return parts.filter(Boolean).join(' ');
  }
  const panels = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('app-review-panel')];
  const titles = () => panels().map(p => text(p.querySelector('h3')!));
  const panel = (title: string) => panels().find(p => text(p.querySelector('h3')!) === title);
  const rows = (title: string) => [...(panel(title)?.querySelectorAll('.recap-row, .recap-item, .recap-note') ?? [])].map(text);

  it('leads with each number before and after', () => {
    render();

    expect(titles()[0]).toBe('What changes');
    expect(rows('What changes')).toEqual(['Severe Threshold 8 \u2192 to 10']);
  });

  it('shows the new Experience at the value it ends up with', () => {
    render({ preview: preview({ stats: [], experiences: [{ label: 'Stagecraft', before: null, after: 3 }] }) });

    expect(rows('What changes')).toEqual(['Stagecraft New, +3']);
  });

  describe('without numbers it can trust', () => {
    const NO_NUMBERS = 'Your damage thresholds go up with your level.';

    it('says what is certain while there is no preview', () => {
      render({ preview: null, levelUpOptions: buildLevelUpOptions({ nextTier: 2, tierTransition: true }), advancements: [{ type: 'GAIN_HP' }] });

      expect(rows('What changes')).toEqual(['Entering Tier 2 gives you +1 Proficiency.', NO_NUMBERS]);
      expect(rows('Advancements')).toEqual(['+1 Hit Points']);
    });

    it('drops the numbers when a chosen subclass card is unknown, since they would miss its bonuses', () => {
      render({ advancements: [{ type: 'UPGRADE_SUBCLASS', subclassCardId: 999 }] });
      expect(rows('What changes')).toEqual([NO_NUMBERS]);

      TestBed.resetTestingModule();
      render({ advancements: [{ type: 'UPGRADE_SUBCLASS', subclassCardId: 101 }] });
      expect(rows('What changes')).toEqual(['Severe Threshold 8 \u2192 to 10']);
    });

    it('explains thresholds left out because the armor is hidden', () => {
      render({ preview: preview({ stats: [{ label: 'Stress', before: 6, after: 7 }] }, true) });

      expect(rows('What changes')).toEqual(['Stress 6 \u2192 to 7', NO_NUMBERS]);
    });
  });

  it('names what each advancement was used for', () => {
    render({
      newExperienceDescription: 'Stagecraft',
      advancements: [
        { type: 'BOOST_TRAITS', traits: ['AGILITY', 'STRENGTH'] },
        { type: 'BOOST_EXPERIENCES', experienceIds: [5], boostNewExperience: true },
        { type: 'MULTICLASS', subclassCardId: 200, multiclassDomainId: 4 },
        { type: 'GAIN_HP' },
      ],
    });

    expect(rows('Advancements')).toEqual([
      'Boost Traits Agility, Strength',
      'Boost Experiences Sailor, Stagecraft',
      'Multiclass Druid, Warden of Renewal, Arcana domain',
      '+1 Hit Points',
    ]);
  });

  it.each([
    ['fails to load', () => throwError(() => new Error('fail'))],
    ['is still loading', () => NEVER],
  ])('still says a new domain was chosen when the domain list %s', (_case, getDomainOptions) => {
    TestBed.overrideProvider(DomainService, { useValue: { getDomainOptions } });
    render({ advancements: [{ type: 'MULTICLASS', subclassCardId: 200, multiclassDomainId: 4 }] });

    expect(rows('Advancements')).toEqual(['Multiclass Druid, Warden of Renewal, and the domain you chose']);
  });

  it('says where every card goes, including the one that makes room', () => {
    render({
      selectedDomainCards: [buildCardData(), buildCardData({ id: 43, name: 'Rage Up' })],
      equippedNewCardIds: [42],
      equippedDomainCards: [{ id: 7, name: 'Rune Ward' }, { id: 8, name: 'Cinder Grasp' }],
      unequipDomainCardId: 7,
      tradeDisplayPairs: [{ gaveUpName: 'Cinder Grasp', receivedName: 'Deft Maneuvers', receivedEquipped: true }],
    });

    expect(rows('Domain Card')).toEqual(['To loadout Fireball', 'To vault Rage Up', 'Moves to vault Rune Ward']);
    expect(rows('Card Trade')).toEqual(['You give up Cinder Grasp', 'You receive Deft Maneuvers, to loadout']);
  });

  it('lists only the stances chosen now', () => {
    render({ martialStanceCards: [buildCardData({ id: 1, name: 'Favored' }), buildCardData({ id: 2, name: 'Defensive' })], selectedStanceIds: [1] });

    expect(rows('Martial Stance')).toEqual(['Favored']);
  });

  describe('Edit links', () => {
    const ALL = {
      levelUpOptions: buildLevelUpOptions({ nextTier: 2, tierTransition: true }),
      companionReviews: [
        { companionId: -1, name: 'Moss', statusLabel: 'Restoring', trainingLabels: [] },
        { companionId: 9, name: 'Rufus', trainingLabels: ['Aware'], experienceDescription: 'Learned to trust' },
      ],
      martialStanceCards: [buildCardData({ id: 1, name: 'Favored' })],
      selectedStanceIds: [1],
      tradeDisplayPairs: [{ gaveUpName: 'A', receivedName: 'B', receivedEquipped: false }],
    };

    it('open the step that each section sums up', () => {
      render({ ...ALL, editable: true });
      const opened: string[] = [];
      fixture.componentInstance.edit.subscribe(step => opened.push(step));

      panels().forEach(p => p.querySelector('button')?.click());

      const steps = computeVisibleTabs(ALL.levelUpOptions, {
        hasMartialStances: true, needsCompanionStep: true, trainingCompanions: [{ companionId: 9, name: 'Rufus' }],
      }).map(tab => tab.id);
      expect([...opened].sort()).toEqual(steps.filter(id => id !== 'review').sort());
      expect(panel('What changes')?.querySelector('button')).toBeNull();
    });

    it('put a companion\'s new Experience with the step that asked for it', () => {
      render(ALL);

      expect(rows('Tier Achievements')).toContain('For Rufus Learned to trust +2');
      expect(rows('Training: Rufus')).toEqual(['Aware']);
    });

    it('are gone while the steps are locked', () => {
      render({ ...ALL, editable: false });
      expect((fixture.nativeElement as HTMLElement).querySelector('button')).toBeNull();
    });
  });
});
