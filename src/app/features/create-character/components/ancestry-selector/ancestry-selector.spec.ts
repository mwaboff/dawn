import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { describe, it, expect, beforeEach } from 'vitest';
import { AncestrySelector, MixedAncestrySelection } from './ancestry-selector';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { FLOW_STEP } from '../../../../shared/models/flow-step.model';

function makeAncestryCard(overrides: Partial<CardData> = {}): CardData {
  return {
    id: 1,
    name: 'Elf',
    description: 'Graceful folk',
    cardType: 'ancestry',
    features: [
      { id: 10, name: 'Darkvision', description: 'See in darkness', subtitle: 'Ancestry Feature' },
      { id: 11, name: 'Trance', description: 'Meditate instead of sleep', subtitle: 'Ancestry Feature' },
    ],
    metadata: { expansionId: 1 },
    ...overrides,
  };
}

@Component({
  template: `
    <app-ancestry-selector
      [cards]="cards"
      [loading]="loading"
      [error]="error"
      [selectedCard]="selectedCard"
      [cardFormat]="cardFormat()"
      [forgedMix]="forgedMix"
      (ancestrySelected)="onAncestrySelected($event)"
      (mixedAncestrySelected)="onMixedSelected($event)"
      (ancestryDeselected)="onDeselected()"
    />
  `,
  imports: [AncestrySelector],
})
class TestHost {
  cardFormat = signal<'classic' | 'beta'>('classic');
  cards: CardData[] = [
    makeAncestryCard(),
    makeAncestryCard({
      id: 2,
      name: 'Dwarf',
      description: 'Stout folk',
      features: [
        { id: 20, name: 'Stonecunning', description: 'Know stone', subtitle: 'Ancestry Feature' },
        { id: 21, name: 'Tough', description: 'Extra resilience', subtitle: 'Ancestry Feature' },
      ],
      metadata: { expansionId: 1 },
    }),
  ];
  loading = false;
  error = false;
  selectedCard: CardData | undefined;
  forgedMix: MixedAncestrySelection | null = null;

  selectedAncestry: CardData | undefined;
  mixedSelection: MixedAncestrySelection | undefined;
  deselectedCount = 0;

  onAncestrySelected(card: CardData): void { this.selectedAncestry = card; }
  onMixedSelected(selection: MixedAncestrySelection): void { this.mixedSelection = selection; }
  onDeselected(): void { this.deselectedCount++; }
}

describe('AncestrySelector', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
    }).compileComponents();
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-ancestry-selector')).toBeTruthy();
  });

  it('should display bloodline banners', () => {
    fixture.detectChanges();
    const banners = fixture.nativeElement.querySelectorAll('.bloodline-banner');
    expect(banners.length).toBe(2);
  });

  it('should default to single mode', () => {
    fixture.detectChanges();
    const activeBanner = fixture.nativeElement.querySelector('.bloodline-banner--active');
    expect(activeBanner.textContent).toContain('Pure Lineage');
  });

  it('should render card selection grid in single mode', () => {
    fixture.detectChanges();
    const grid = fixture.nativeElement.querySelector('app-card-selection-grid');
    expect(grid).toBeTruthy();
  });

  it('should switch to mixed mode when Mixed Heritage banner is clicked', () => {
    fixture.detectChanges();
    const banners = fixture.nativeElement.querySelectorAll('.bloodline-banner');
    banners[1].click();
    fixture.detectChanges();
    const activeBanner = fixture.nativeElement.querySelector('.bloodline-banner--active');
    expect(activeBanner.textContent).toContain('Mixed Heritage');
  });

  it('should emit ancestryDeselected when switching to mixed mode', () => {
    fixture.detectChanges();
    const banners = fixture.nativeElement.querySelectorAll('.bloodline-banner');
    banners[1].click();
    expect(host.deselectedCount).toBe(1);
  });

  it('should show step instruction in mixed mode', () => {
    fixture.detectChanges();
    const banners = fixture.nativeElement.querySelectorAll('.bloodline-banner');
    banners[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Choose two ancestries to blend');
  });

  it('should not show proceed button with fewer than 2 ancestries selected', () => {
    fixture.detectChanges();
    const banners = fixture.nativeElement.querySelectorAll('.bloodline-banner');
    banners[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.btn--primary')).toBeNull();
  });

  it('should reset mixed state when switching back to single mode', () => {
    fixture.detectChanges();
    const component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
    component.setMode('mixed');
    component.selectedAncestries.set([makeAncestryCard(), makeAncestryCard({ id: 2 })]);
    component.setMode('single');
    fixture.detectChanges();
    expect(component.selectedAncestries()).toEqual([]);
  });

  describe('Feature Forge', () => {
    let component: AncestrySelector;

    beforeEach(() => {
      fixture.detectChanges();
      component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
      component.setMode('mixed');
      component.onAncestriesSelected([host.cards[0], host.cards[1]]);
      component.proceedToFeatures();
      fixture.detectChanges();
    });

    it('should display ancestry names in forge columns', () => {
      const names = fixture.nativeElement.querySelectorAll('.forge-ancestry-name');
      expect(names.length).toBe(2);
      expect(names[0].textContent).toContain('Elf');
      expect(names[1].textContent).toContain('Dwarf');
    });

    it('should display features as selectable buttons', () => {
      const features = fixture.nativeElement.querySelectorAll('.forge-feature');
      expect(features.length).toBe(4);
    });

    it('should highlight selected feature', () => {
      const features = fixture.nativeElement.querySelectorAll('.forge-feature');
      features[0].click();
      fixture.detectChanges();
      expect(features[0].classList.contains('forge-feature--selected')).toBe(true);
    });

    it('should deselect feature when clicked again', () => {
      component.toggleFeature(1, host.cards[0].features![0]);
      component.toggleFeature(1, host.cards[0].features![0]);
      expect(component.isFeatureSelected(1, host.cards[0].features![0])).toBe(false);
    });

    it('should show forge result when both features selected', () => {
      component.toggleFeature(1, host.cards[0].features![0]);
      component.toggleFeature(2, host.cards[1].features![0]);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.forge-result')).toBeTruthy();
      expect(fixture.nativeElement.textContent).toContain('Elf / Dwarf');
    });

    it('should not show forge result with only one feature selected', () => {
      component.toggleFeature(1, host.cards[0].features![0]);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.forge-result')).toBeNull();
    });

    it('should emit mixedAncestrySelected on confirm', () => {
      component.toggleFeature(1, host.cards[0].features![0]);
      component.toggleFeature(2, host.cards[1].features![0]);
      component.confirmMixedSelection();
      expect(host.mixedSelection).toBeDefined();
      expect(host.mixedSelection!.ancestry1.name).toBe('Elf');
      expect(host.mixedSelection!.ancestry2.name).toBe('Dwarf');
      expect(host.mixedSelection!.feature1.name).toBe('Darkvision');
      expect(host.mixedSelection!.feature2.name).toBe('Stonecunning');
      expect(host.mixedSelection!.expansionId).toBe(1);
    });

    it('includes raw features (with modifiers) when ancestry metadata exposes them', () => {
      const rawElfFeature = {
        id: 10,
        name: 'Darkvision',
        description: 'See in darkness',
        featureType: 'PASSIVE',
        expansionId: 1,
        costTagIds: [],
        costTags: [],
        modifiers: [{ id: 1, target: 'BONUS_EXPERIENCE_MODIFIER', operation: 'ADD', value: 1, createdAt: '', lastModifiedAt: '' }],
      };
      host.cards = [
        makeAncestryCard({ metadata: { expansionId: 1, features: [rawElfFeature] } }),
        makeAncestryCard({
          id: 2,
          name: 'Dwarf',
          features: [{ id: 20, name: 'Stonecunning', description: 'Know stone', subtitle: 'Ancestry Feature' }],
          metadata: { expansionId: 1, features: [{ id: 20, name: 'Stonecunning', description: 'Know stone', featureType: 'PASSIVE', expansionId: 1, costTagIds: [], costTags: [] }] },
        }),
      ];
      fixture.detectChanges();
      component.setMode('mixed');
      component.onAncestriesSelected([host.cards[0], host.cards[1]]);
      component.proceedToFeatures();
      component.toggleFeature(1, host.cards[0].features![0]);
      component.toggleFeature(2, host.cards[1].features![0]);
      component.confirmMixedSelection();

      expect(host.mixedSelection!.feature1Raw).toEqual(rawElfFeature);
      expect(host.mixedSelection!.feature1Raw?.modifiers?.[0].target).toBe('BONUS_EXPERIENCE_MODIFIER');
      expect(host.mixedSelection!.feature2Raw?.id).toBe(20);
    });

    it('should show back link in feature forge step', () => {
      expect(fixture.nativeElement.querySelector('.back-link')).toBeTruthy();
    });

    it('should go back to ancestry selection when back link is clicked', () => {
      const backLink = fixture.nativeElement.querySelector('.back-link') as HTMLButtonElement;
      backLink.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Choose two ancestries to blend');
    });
  });

  describe('with a mix already forged', () => {
    let component: AncestrySelector;

    beforeEach(() => {
      const [ancestry1, ancestry2] = host.cards;
      host.forgedMix = {
        ancestry1, ancestry2, feature1: ancestry1.features![0], feature2: ancestry2.features![1], expansionId: 1,
      };
      fixture.detectChanges();
      component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
    });

    it('shows the forged mix with its features selected', () => {
      const selected = [...fixture.nativeElement.querySelectorAll('.forge-feature--selected .forge-feature__name')];
      expect(selected.map(n => (n as HTMLElement).textContent)).toEqual(['Darkvision', 'Tough']);
      expect(host.deselectedCount).toBe(0);
    });

    it.each([
      ['a feature is changed', () => component.toggleFeature(1, host.cards[0].features![0])],
      ['the ancestries are changed', () => component.backToAncestries()],
      ['Pure Lineage is chosen', () => component.setMode('single')],
    ])('discards the forged mix when %s', (_label, edit) => {
      edit();
      expect(host.deselectedCount).toBe(1);
    });
  });

  describe('One feature from each position', () => {
    let component: AncestrySelector;

    /** `ids` in the order the API happens to return them; the lower id is the ancestry's first feature. */
    function ancestry(id: number, ids: number[], isOfficial = true): CardData {
      return makeAncestryCard({
        id,
        name: `Ancestry ${id}`,
        features: ids.map(featureId => ({ id: featureId, name: `Feature ${featureId}`, description: '' })),
        metadata: { expansionId: 1, isOfficial },
      });
    }

    function forge(...cards: CardData[]): void {
      fixture.detectChanges();
      component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
      component.setMode('mixed');
      component.onAncestriesSelected(cards);
      component.proceedToFeatures();
      fixture.detectChanges();
    }

    function option(featureId: number): HTMLButtonElement {
      const options = fixture.nativeElement.querySelectorAll('.forge-feature') as NodeListOf<HTMLButtonElement>;
      return [...options].find(o => o.textContent?.includes(`Feature ${featureId}`))!;
    }

    function choose(featureId: number): void {
      option(featureId).click();
      fixture.detectChanges();
    }

    it('blocks the same position on the other ancestry, whatever order the features arrive in', () => {
      forge(ancestry(1, [10, 11]), ancestry(2, [21, 20]));

      choose(10);

      expect(option(20).disabled).toBe(true);
      expect(option(21).disabled).toBe(false);
    });

    it('frees the other ancestry again once the choice is undone', () => {
      forge(ancestry(1, [10, 11]), ancestry(2, [20, 21]));

      choose(10);
      choose(10);

      expect(option(20).disabled).toBe(false);
    });

    it('lists features in position order', () => {
      forge(ancestry(1, [11, 10]), ancestry(2, [20, 21]));

      const names = [...fixture.nativeElement.querySelectorAll('.forge-feature__name')].map(n => (n as HTMLElement).textContent);
      expect(names).toEqual(['Feature 10', 'Feature 11', 'Feature 20', 'Feature 21']);
    });

    it('does not restrict a homebrew ancestry', () => {
      forge(ancestry(1, [10, 11]), ancestry(2, [20, 21], false));

      choose(10);
      choose(20);

      expect(component.mixedSelectionComplete()).toBe(true);
    });

    it('does not restrict an ancestry without exactly two features', () => {
      forge(ancestry(1, [10, 11]), ancestry(2, [20]));

      choose(10);

      expect(option(20).disabled).toBe(false);
    });

    describe('in beta', () => {
      beforeEach(() => host.cardFormat.set('beta'));

      it('keeps a blocked feature focusable, says why, and ignores a click on it', () => {
        forge(ancestry(1, [10, 11]), ancestry(2, [20, 21]));

        choose(10);

        expect(option(20).disabled).toBe(false);
        expect(option(20).getAttribute('aria-disabled')).toBe('true');
        expect(option(20).textContent).toContain('Ancestry 1 already gives its first feature.');

        choose(20);
        expect(option(20).getAttribute('aria-pressed')).toBe('false');
      });

      it('labels each feature with its position', () => {
        forge(ancestry(1, [10, 11]), ancestry(2, [20, 21]));

        expect(option(10).textContent).toContain('First feature');
        expect(option(21).textContent).toContain('Second feature');
      });

      it('claims no position for a homebrew ancestry', () => {
        forge(ancestry(1, [10, 11]), ancestry(2, [20, 21], false));

        expect(option(20).textContent).not.toContain('First feature');
      });

      it('marks the chosen feature in words', () => {
        forge(ancestry(1, [10, 11]), ancestry(2, [20, 21]));

        choose(10);

        expect(option(10).textContent).toContain('Selected');
        expect(option(21).textContent).not.toContain('Selected');
      });
    });

    it('explains the restriction only when it applies', () => {
      forge(ancestry(1, [10, 11]), ancestry(2, [20, 21]));
      expect(fixture.nativeElement.querySelector('.step-instruction')).toBeTruthy();

      component.backToAncestries();
      forge(ancestry(1, [10, 11]), ancestry(2, [20]));
      expect(fixture.nativeElement.querySelector('.step-instruction')).toBeNull();
    });
  });

  describe('beta mode (cardFormat="beta")', () => {
    beforeEach(() => {
      host.cardFormat.set('beta');
    });

    it('renders EntitySelectionGrid instead of CardSelectionGrid in single mode', () => {
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-entity-selection-grid')).toBeTruthy();
      expect(compiled.querySelector('app-card-selection-grid')).toBeFalsy();
    });

    it('emits ancestrySelected when a card is picked in beta single mode', () => {
      fixture.detectChanges();
      const component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
      component.onSingleAncestrySelected(host.cards[0]);
      expect(host.selectedAncestry?.id).toBe(host.cards[0].id);
    });

    it('renders EntitySelectionGrid instead of CardSelectionGrid in mixed mode', () => {
      fixture.detectChanges();
      const banners = fixture.nativeElement.querySelectorAll('.bloodline-banner');
      banners[1].click();
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-entity-selection-grid')).toBeTruthy();
      expect(compiled.querySelector('app-card-selection-grid')).toBeFalsy();
    });

    it('still supports picking two ancestries and proceeding to the feature forge in beta mode', () => {
      fixture.detectChanges();
      const component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
      component.setMode('mixed');
      component.onAncestriesSelected([host.cards[0], host.cards[1]]);
      fixture.detectChanges();

      expect(component.canProceedToFeatures()).toBe(true);
    });

    describe('using the mix', () => {
      const button = () =>
        fixture.nativeElement.querySelector('.forge-result .btn') as HTMLButtonElement;

      function pickBoth(): void {
        fixture.detectChanges();
        const component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
        component.setMode('mixed');
        component.onAncestriesSelected([host.cards[0], host.cards[1]]);
        component.proceedToFeatures();
        component.toggleFeature(1, host.cards[0].features![0]);
        component.toggleFeature(2, host.cards[1].features![1]);
        fixture.detectChanges();
      }

      it('offers "Use this ancestry"', () => {
        pickBoth();
        expect(button().textContent).toContain('Use this ancestry');

        button().click();
        expect(host.mixedSelection?.feature2.name).toBe('Tough');
      });

      it('says the ancestry is selected once used, and does not use it twice', () => {
        const [ancestry1, ancestry2] = host.cards;
        host.forgedMix = {
          ancestry1, ancestry2, feature1: ancestry1.features![0], feature2: ancestry2.features![1], expansionId: 1,
        };
        fixture.detectChanges();

        expect(button().textContent).toContain('Ancestry selected');
        expect(button().getAttribute('aria-disabled')).toBe('true');

        button().click();
        expect(host.mixedSelection).toBeUndefined();
      });
    });

    it('moves focus to the features when they open', async () => {
      fixture.detectChanges();
      const component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
      document.body.appendChild(fixture.nativeElement);
      component.setMode('mixed');
      component.onAncestriesSelected([host.cards[0], host.cards[1]]);
      component.proceedToFeatures();
      await fixture.whenStable();

      expect(document.activeElement?.classList.contains('back-link')).toBe(true);
    });
  });

  describe('missing', () => {
    let component: AncestrySelector;
    const missing = () => fixture.debugElement.children[0].injector.get(FLOW_STEP).missing();

    beforeEach(() => {
      fixture.detectChanges();
      component = fixture.debugElement.children[0].componentInstance as AncestrySelector;
    });

    it('asks for an ancestry in single mode', () => {
      expect(missing()).toBe('Choose an ancestry to continue.');
    });

    it('walks through a mix up to using it', () => {
      const [elf, dwarf] = host.cards;

      component.setMode('mixed');
      expect(missing()).toBe('Choose two ancestries to continue.');
      component.onAncestriesSelected([elf]);
      expect(missing()).toBe('Choose one more ancestry to continue.');
      component.onAncestriesSelected([elf, dwarf]);
      expect(missing()).toBe('Choose features to continue.');
      component.proceedToFeatures();
      expect(missing()).toBe('Choose a feature from each ancestry to continue.');
      component.toggleFeature(elf.id, elf.features![0]);
      expect(missing()).toBe('Choose a feature from Dwarf to continue.');
      component.toggleFeature(dwarf.id, dwarf.features![1]);
      expect(missing()).toBe('Select "Use this ancestry" to continue.');
    });
  });

  it('has nothing missing once the page holds an ancestry', () => {
    host.selectedCard = host.cards[0];
    fixture.detectChanges();
    expect(fixture.debugElement.children[0].injector.get(FLOW_STEP).missing()).toBeNull();
  });
});
