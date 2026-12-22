import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { of } from 'rxjs';

import { AdvancementsStep } from './advancements-step';
import { AvailableAdvancement, AdvancementChoice, LevelUpOptionsResponse } from '../../models/level-up-api.model';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { SubclassService } from '../../../../shared/services/subclass.service';
import { SubclassPathService } from '../../../../shared/services/subclass-path.service';
import { FLOW_STEP } from '../../../../shared/models/flow-step.model';
import { storeSheetLayout } from '../../../../shared/testing/sheet-layout.stub';

const mockCharacterSheet: CharacterSheetView = {
  id: 1,
  ownerId: 1,
  name: 'Test Hero',
  level: 2,
  proficiency: { base: 1, modified: 1, hasModifier: false, modifierSources: [] },
  evasion: { base: 10, modified: 10, hasModifier: false, modifierSources: [] },
  hitPointMax: { base: 6, modified: 6, hasModifier: false, modifierSources: [] },
  armorScore: { base: 0, modified: 0, hasModifier: false, modifierSources: [] },
  majorDamageThreshold: { base: 4, modified: 4, hasModifier: false, modifierSources: [] },
  severeDamageThreshold: { base: 8, modified: 8, hasModifier: false, modifierSources: [] },
  armorRestricted: false,
  hopeMax: { base: 5, modified: 5, hasModifier: false, modifierSources: [] },
  stressMax: { base: 5, modified: 5, hasModifier: false, modifierSources: [] },
  hitPointMarked: 0,
  armorMarked: 0,
  armorMax: 0,
  hopeMarked: 0,
  stressMarked: 0,
  gold: 0,
  traits: [
    { name: 'Agility', abbreviation: 'AGI', modifier: { base: 2, modified: 2, hasModifier: false, modifierSources: [] }, marked: false },
    { name: 'Strength', abbreviation: 'STR', modifier: { base: 1, modified: 1, hasModifier: false, modifierSources: [] }, marked: false },
    { name: 'Finesse', abbreviation: 'FIN', modifier: { base: 0, modified: 0, hasModifier: false, modifierSources: [] }, marked: true },
    { name: 'Instinct', abbreviation: 'INS', modifier: { base: -1, modified: -1, hasModifier: false, modifierSources: [] }, marked: false },
    { name: 'Presence', abbreviation: 'PRE', modifier: { base: 1, modified: 1, hasModifier: false, modifierSources: [] }, marked: false },
    { name: 'Knowledge', abbreviation: 'KNO', modifier: { base: 0, modified: 0, hasModifier: false, modifierSources: [] }, marked: false },
  ],
  activePrimaryWeapon: null,
  activeSecondaryWeapon: null,
  activeArmor: null,
  classCards: [],
  subclassCards: [],
  ancestryCards: [],
  communityCards: [],
  domainCards: [],
  equippedDomainCards: [],
  vaultDomainCards: [],
  maxEquippedDomainCards: 5,
  inventoryWeapons: [],
  inventoryArmors: [],
  inventoryItems: [],
  experiences: [
    { id: 1, description: 'Survived the Wilds', modifier: 2 },
    { id: 2, description: 'Defeated the Dragon', modifier: 3 },
  ],
  classEntries: [],
};

const mockLevelUpOptions: LevelUpOptionsResponse = {
  currentLevel: 1,
  nextLevel: 2,
  currentTier: 1,
  nextTier: 2,
  tierTransition: true,
  availableAdvancements: [],
  domainCardLevelCap: 10,
  gainDomainCardLevelCap: 10,
  gainDomainCardLevelCaps: [10, 10],
  accessibleDomainIds: [],
  domainAccess: [],
  equippedDomainCardCount: 2,
  maxEquippedDomainCards: 5,
};

const sampleAdvancements: AvailableAdvancement[] = [
  { type: 'GAIN_HP', description: 'Increase HP by 1', cost: 1, limitPerTier: 2, usedInTier: 0, remaining: 2, mutuallyExclusiveWith: [], unavailableReason: null },
  { type: 'GAIN_STRESS', description: 'Increase Stress by 1', cost: 1, limitPerTier: 2, usedInTier: 0, remaining: 2, mutuallyExclusiveWith: [], unavailableReason: null },
  { type: 'BOOST_TRAITS', description: 'Boost two traits', cost: 1, limitPerTier: 2, usedInTier: 0, remaining: 2, mutuallyExclusiveWith: [], unavailableReason: null },
  { type: 'BOOST_EVASION', description: 'Increase Evasion', cost: 1, limitPerTier: 1, usedInTier: 1, remaining: 0, mutuallyExclusiveWith: [], unavailableReason: 'All slots for this option are used' },
  { type: 'BOOST_PROFICIENCY', description: 'Increase Proficiency', cost: 2, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: [], unavailableReason: null },
  { type: 'MULTICLASS', description: 'Gain a new class', cost: 2, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['UPGRADE_SUBCLASS'], unavailableReason: null },
];

@Component({
  template: `
    <app-advancements-step
      [availableAdvancements]="advancements()"
      [characterSheet]="characterSheet()"
      [levelUpOptions]="levelUpOptions()"
      [initialAdvancements]="initialAdvancements()"
      (advancementsChanged)="onAdvancementsChanged($event)"
    />
  `,
  imports: [AdvancementsStep],
})
class TestHost {
  advancements = signal<AvailableAdvancement[]>(sampleAdvancements);
  characterSheet = signal<CharacterSheetView>(mockCharacterSheet);
  levelUpOptions = signal<LevelUpOptionsResponse>(mockLevelUpOptions);
  initialAdvancements = signal<AdvancementChoice[]>([]);
  lastEmittedAdvancements: AdvancementChoice[] | null = null;

  onAdvancementsChanged(choices: AdvancementChoice[]): void {
    this.lastEmittedAdvancements = choices;
  }
}

describe('AdvancementsStep', () => {
  let hostFixture: ComponentFixture<TestHost>;
  let host: TestHost;

  const mockSubclassService = { getSubclasses: vi.fn().mockReturnValue(of([])) };
  const mockSubclassPathService = { getSubclassPaths: vi.fn().mockReturnValue(of([])) };

  beforeEach(async () => {
    localStorage.clear();
    storeSheetLayout('classic');
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        { provide: SubclassService, useValue: mockSubclassService },
        { provide: SubclassPathService, useValue: mockSubclassPathService },
      ],
    }).compileComponents();

    hostFixture = TestBed.createComponent(TestHost);
    host = hostFixture.componentInstance;
    hostFixture.detectChanges();
  });

  it('should create', () => {
    const el = hostFixture.nativeElement.querySelector('app-advancements-step');
    expect(el).toBeTruthy();
  });

  it('should render all advancement tiles', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');
    expect(tiles.length).toBe(6);
  });

  it('should display advancement labels and descriptions', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const labels = compiled.querySelectorAll('.advancement-tile__label');
    const descriptions = compiled.querySelectorAll('.advancement-tile__description');

    expect(labels[0].textContent?.trim()).toBe('Boost HP Max');
    expect(descriptions[0].textContent?.trim()).toBe('Increase HP by 1');
  });

  it('should display a friendly label for the combo die advancement', () => {
    host.advancements.set([
      { type: 'UPGRADE_COMBO_DIE', description: 'Step your Combo Die up one size', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: [], unavailableReason: null },
    ]);
    hostFixture.detectChanges();

    const label = (hostFixture.nativeElement as HTMLElement).querySelector('.advancement-tile__label');
    expect(label?.textContent?.trim()).toBe('Upgrade Combo Die');
  });

  it('should show a die preview arrow when the combo die advancement is selected', () => {
    host.advancements.set([
      { type: 'UPGRADE_COMBO_DIE', description: 'Step your Combo Die up one size', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: [], unavailableReason: null },
    ]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    (compiled.querySelector('.advancement-tile') as HTMLElement).click();
    hostFixture.detectChanges();

    const arrow = compiled.querySelector('.stat-boost-arrow');
    expect(arrow?.textContent).toContain('d4 → d6');
  });

  it('should base the combo die preview arrow on the sheet\'s current die', () => {
    host.characterSheet.set({ ...mockCharacterSheet, comboDie: 'D8' });
    host.advancements.set([
      { type: 'UPGRADE_COMBO_DIE', description: 'Step your Combo Die up one size', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: [], unavailableReason: null },
    ]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    (compiled.querySelector('.advancement-tile') as HTMLElement).click();
    hostFixture.detectChanges();

    const arrow = compiled.querySelector('.stat-boost-arrow');
    expect(arrow?.textContent).toContain('d8 → d10');
  });

  it('should display remaining counts', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const counts = compiled.querySelectorAll('.advancement-tile__count');

    expect(counts[0].textContent?.trim()).toBe('2 left');
    expect(counts[3].textContent?.trim()).toBe('0 left');
  });

  it('should name every option an advancement is exclusive with', () => {
    host.advancements.set([
      { ...sampleAdvancements[5] },
      { type: 'UPGRADE_SUBCLASS', description: 'Next card', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: ['MULTICLASS'], unavailableReason: null },
    ]);
    hostFixture.detectChanges();

    const note = (hostFixture.nativeElement as HTMLElement).querySelector('.advancement-tile__exclusive');
    expect(note?.textContent).toBe('Exclusive with Multiclass');
  });

  it('should say when an option uses both advancements', () => {
    const notes = (hostFixture.nativeElement as HTMLElement).querySelectorAll('.advancement-tile__cost');

    expect(notes.length).toBe(2);
    expect(notes[0].textContent).toBe('Uses both advancements for this level');
  });

  it('should say why an option is unavailable', () => {
    const tile = (hostFixture.nativeElement as HTMLElement).querySelectorAll('.advancement-tile')[3];

    expect(tile.textContent).toContain('All slots for this option are used');
  });

  it('should fill both slots with a single two-slot option', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    (tiles[4] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(compiled.querySelector('.step-instruction')?.textContent).toContain('2/2');
    expect(tiles[0].classList.contains('disabled')).toBe(true);
  });

  it('should disable two-slot options once another option is chosen', () => {
    const tiles = (hostFixture.nativeElement as HTMLElement).querySelectorAll('.advancement-tile');

    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(tiles[4].classList.contains('disabled')).toBe(true);
    expect(tiles[5].classList.contains('disabled')).toBe(true);
  });

  it('should emit an unfinished choice so the parent never works from a stale selection', () => {
    const tiles = (hostFixture.nativeElement as HTMLElement).querySelectorAll('.advancement-tile');

    (tiles[2] as HTMLElement).click();

    expect(host.lastEmittedAdvancements).toEqual([{ type: 'BOOST_TRAITS' }]);
  });

  it('should enforce exclusivity between one-slot options', () => {
    host.advancements.set([
      { ...sampleAdvancements[0], mutuallyExclusiveWith: ['GAIN_STRESS'] },
      sampleAdvancements[1],
    ]);
    hostFixture.detectChanges();
    const tiles = (hostFixture.nativeElement as HTMLElement).querySelectorAll('.advancement-tile');

    (tiles[1] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(tiles[0].classList.contains('disabled')).toBe(true);
  });

  describe('two subclass upgrades', () => {
    let step: AdvancementsStep;

    beforeEach(() => {
      host.initialAdvancements.set([
        { type: 'UPGRADE_SUBCLASS', subclassCardId: 101 },
        { type: 'UPGRADE_SUBCLASS', subclassCardId: 102 },
      ]);
      const fixture = TestBed.createComponent(TestHost);
      fixture.componentInstance.initialAdvancements.set(host.initialAdvancements());
      fixture.detectChanges();
      step = fixture.debugElement.children[0].componentInstance as AdvancementsStep;
    });

    it('should build the second upgrade on the first', () => {
      expect(step.getEarlierUpgrades(1)).toEqual([{ type: 'UPGRADE_SUBCLASS', subclassCardId: 101 }]);
    });

    it('should reset the second upgrade when the first changes', () => {
      step.onConfigChangedForInstance('UPGRADE_SUBCLASS', 0, { type: 'UPGRADE_SUBCLASS', subclassCardId: 201 });

      expect(step.selectedChoices()).toEqual([
        { type: 'UPGRADE_SUBCLASS', subclassCardId: 201 },
        { type: 'UPGRADE_SUBCLASS' },
      ]);
    });
  });

  it('should toggle selection when tile is clicked', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(tiles[0].classList.contains('selected')).toBe(true);
  });

  it('should deselect when a selected tile is clicked again', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();
    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(tiles[0].classList.contains('selected')).toBe(false);
  });

  it('should allow selecting up to 2 advancements', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();
    (tiles[1] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(tiles[0].classList.contains('selected')).toBe(true);
    expect(tiles[1].classList.contains('selected')).toBe(true);
  });

  it('should disable unselected tiles when 2 are selected', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();
    (tiles[1] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(tiles[2].classList.contains('disabled')).toBe(true);
  });

  it('should disable tiles with remaining=0', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    expect(tiles[3].classList.contains('disabled')).toBe(true);
  });

  it('should emit advancementsChanged for non-config advancements', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    // Select GAIN_HP (no config needed)
    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(host.lastEmittedAdvancements).toBeTruthy();
    expect(host.lastEmittedAdvancements?.length).toBe(1);
    expect(host.lastEmittedAdvancements?.[0].type).toBe('GAIN_HP');
  });

  it('should show config panel for configurable advancement types', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    // Select BOOST_TRAITS (index 2, needs config)
    (tiles[2] as HTMLElement).click();
    hostFixture.detectChanges();

    const configWrapper = compiled.querySelector('.advancement-config-wrapper');
    expect(configWrapper).toBeTruthy();
  });

  it('should not show config panel for non-configurable advancements', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    // Select GAIN_HP (index 0, no config)
    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();

    const configWrapper = compiled.querySelector('.advancement-config-wrapper');
    expect(configWrapper).toBeNull();
  });

  it('should display selection count', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const instruction = compiled.querySelector('.step-instruction');

    expect(instruction?.textContent).toContain('0/2');

    const tiles = compiled.querySelectorAll('.advancement-tile');
    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(instruction?.textContent).toContain('1/2');
  });

  it('should set aria-pressed on selected tiles', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();

    expect(tiles[0].getAttribute('aria-pressed')).toBe('true');
    expect(tiles[1].getAttribute('aria-pressed')).toBe('false');
  });

  it('should set aria-disabled on disabled tiles', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    // BOOST_EVASION (index 3) has remaining=0
    expect(tiles[3].getAttribute('aria-disabled')).toBe('true');
  });

  it('should show stat arrow for GAIN_HP when selected', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    (tiles[0] as HTMLElement).click();
    hostFixture.detectChanges();

    const arrow = tiles[0].querySelector('.stat-boost-arrow');
    expect(arrow).toBeTruthy();
    expect(arrow?.textContent).toContain('6 → 7');
  });

  it('should show stat arrow for GAIN_STRESS when selected', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    (tiles[1] as HTMLElement).click();
    hostFixture.detectChanges();

    const arrow = tiles[1].querySelector('.stat-boost-arrow');
    expect(arrow).toBeTruthy();
    expect(arrow?.textContent).toContain('5 → 6');
  });

  it('should not show stat arrow when tile is not selected', () => {
    const compiled = hostFixture.nativeElement as HTMLElement;
    const tiles = compiled.querySelectorAll('.advancement-tile');

    const arrow = tiles[0].querySelector('.stat-boost-arrow');
    expect(arrow).toBeNull();
  });

  it('should hide exclusive note when exclusive type is not in available advancements', () => {
    host.advancements.set([
      { type: 'BOOST_PROFICIENCY', description: 'Increase Proficiency', cost: 2, limitPerTier: 1, usedInTier: 0, remaining: 1, mutuallyExclusiveWith: [], unavailableReason: null },
    ]);
    hostFixture.detectChanges();

    const compiled = hostFixture.nativeElement as HTMLElement;
    const exclusives = compiled.querySelectorAll('.advancement-tile__exclusive');
    expect(exclusives.length).toBe(0);
  });

  describe('duplicate advancement selections', () => {
    it('should show quantity badge when a tile is selected', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();

      const qtyValue = tiles[0].querySelector('.qty-value');
      expect(qtyValue).toBeTruthy();
      expect(qtyValue?.textContent?.trim()).toBe('×1');
    });

    it('should show increment button when type can be selected twice', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      // GAIN_HP has remaining=2, so can be incremented
      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();

      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]');
      expect(incrementBtn).toBeTruthy();
    });

    it('should not show increment button when remaining is 1', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      // BOOST_PROFICIENCY has remaining=1
      (tiles[4] as HTMLElement).click();
      hostFixture.detectChanges();

      const incrementBtn = tiles[4].querySelector('.qty-btn[aria-label="Add another"]');
      expect(incrementBtn).toBeNull();
    });

    it('should not show increment button when total selections are already 2', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      // Select two different types
      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();
      (tiles[1] as HTMLElement).click();
      hostFixture.detectChanges();

      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]');
      expect(incrementBtn).toBeNull();
    });

    it('should increment to ×2 when increment button is clicked', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();

      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      const qtyValue = tiles[0].querySelector('.qty-value');
      expect(qtyValue?.textContent?.trim()).toBe('×2');
      expect(qtyValue?.classList.contains('highlighted')).toBe(true);
    });

    it('should show decrement button when selected ×2', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();
      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      const decrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Remove one"]');
      expect(decrementBtn).toBeTruthy();
    });

    it.each(['Enter', ' '])('should not toggle the tile when "%s" is pressed on the add button', key => {
      const tile = (hostFixture.nativeElement as HTMLElement).querySelector('.advancement-tile') as HTMLElement;
      tile.click();
      hostFixture.detectChanges();

      tile.querySelector('.qty-btn')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      hostFixture.detectChanges();

      expect(tile.classList.contains('selected')).toBe(true);
    });

    it('should decrement from ×2 to ×1', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();
      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      const decrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Remove one"]') as HTMLElement;
      decrementBtn.click();
      hostFixture.detectChanges();

      const qtyValue = tiles[0].querySelector('.qty-value');
      expect(qtyValue?.textContent?.trim()).toBe('×1');
    });

    it('should remove both instances when tile is clicked at ×2', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();
      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      // Click the tile itself to deselect
      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();

      expect(tiles[0].classList.contains('selected')).toBe(false);
      const qtyValue = tiles[0].querySelector('.qty-value');
      expect(qtyValue).toBeNull();
    });

    it('should emit advancementsChanged with 2 entries for ×2 non-config type', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();
      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      expect(host.lastEmittedAdvancements?.length).toBe(2);
      expect(host.lastEmittedAdvancements?.[0].type).toBe('GAIN_HP');
      expect(host.lastEmittedAdvancements?.[1].type).toBe('GAIN_HP');
    });

    it('should show cumulative stat arrow for GAIN_HP ×2', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();
      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      const arrow = tiles[0].querySelector('.stat-boost-arrow');
      expect(arrow?.textContent).toContain('6 → 8');
    });

    it('should show two config panels for configurable type at ×2', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      // Select BOOST_TRAITS (index 2, remaining=2, configurable)
      (tiles[2] as HTMLElement).click();
      hostFixture.detectChanges();
      const incrementBtn = tiles[2].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      const configWrappers = compiled.querySelectorAll('.advancement-config-wrapper');
      expect(configWrappers.length).toBe(2);
    });

    it('should show selection labels when configurable type is at ×2', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[2] as HTMLElement).click();
      hostFixture.detectChanges();
      const incrementBtn = tiles[2].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      const labels = compiled.querySelectorAll('.config-instance-label');
      expect(labels.length).toBe(2);
      expect(labels[0].textContent).toContain('Selection 1');
      expect(labels[1].textContent).toContain('Selection 2');
    });

    it('should not show selection labels for configurable type at ×1', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[2] as HTMLElement).click();
      hostFixture.detectChanges();

      const labels = compiled.querySelectorAll('.config-instance-label');
      expect(labels.length).toBe(0);
    });

    it('should count the automatic tier increase in the BOOST_PROFICIENCY arrow', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      // Select BOOST_PROFICIENCY (index 4)
      (tiles[4] as HTMLElement).click();
      hostFixture.detectChanges();

      const arrow = tiles[4].querySelector('.stat-boost-arrow');
      expect(arrow).toBeTruthy();
      expect(arrow?.textContent).toContain('2 → 3');
    });

    it('should update selection count display for ×2', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const instruction = compiled.querySelector('.step-instruction');
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();
      expect(instruction?.textContent).toContain('1/2');

      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();
      expect(instruction?.textContent).toContain('2/2');
    });

    it('should disable other tiles when same type is selected ×2', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const tiles = compiled.querySelectorAll('.advancement-tile');

      (tiles[0] as HTMLElement).click();
      hostFixture.detectChanges();
      const incrementBtn = tiles[0].querySelector('.qty-btn[aria-label="Add another"]') as HTMLElement;
      incrementBtn.click();
      hostFixture.detectChanges();

      expect(tiles[1].classList.contains('disabled')).toBe(true);
      expect(tiles[2].classList.contains('disabled')).toBe(true);
    });
  });
});

describe('AdvancementsStep in the beta layout', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  let step: AdvancementsStep;
  let el: HTMLElement;

  const UPGRADE: AvailableAdvancement = {
    type: 'UPGRADE_SUBCLASS', description: 'Next card', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 2,
    mutuallyExclusiveWith: ['MULTICLASS'], unavailableReason: null,
  };

  const EXPERIENCES: AvailableAdvancement = {
    type: 'BOOST_EXPERIENCES', description: 'Two Experiences', cost: 1, limitPerTier: 1, usedInTier: 0, remaining: 2,
    mutuallyExclusiveWith: [], unavailableReason: null,
  };
  const TROUBADOUR: CardData[] = ['FOUNDATION', 'SPECIALIZATION', 'MASTERY'].map((level, i) => ({
    id: 100 + i, name: `Troubadour ${level}`, description: '', cardType: 'subclass',
    metadata: { subclassPathId: 1, subclassPathName: 'Troubadour', level },
  }));

  function create(initial: AdvancementChoice[] = [], change: (host: TestHost) => void = () => undefined): void {
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    host.advancements.set([...sampleAdvancements, UPGRADE, EXPERIENCES]);
    change(host);
    host.initialAdvancements.set(initial);
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
    step = fixture.debugElement.children[0].componentInstance as AdvancementsStep;
  }

  const addButton = (label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="Add ${label}"]`)!;
  const removeButtons = (label: string) => el.querySelectorAll<HTMLButtonElement>(`button[aria-label="Remove ${label}"]`);
  const entries = () => Array.from(el.querySelectorAll('.flow-tray__entry'));
  const types = () => step.selectedChoices().map(c => c.type);
  const reasonFor = (label: string) => {
    const id = addButton(label).getAttribute('aria-describedby');
    return id ? el.querySelector(`#${id}`)?.textContent?.trim() : null;
  };

  function click(button: HTMLElement): void {
    button.click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    storeSheetLayout('beta');
    TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        { provide: SubclassService, useValue: { getSubclasses: () => of(TROUBADOUR) } },
        { provide: SubclassPathService, useValue: { getSubclassPaths: () => of([]) } },
      ],
    });
  });

  it('shows the tray instead of the classic tiles', () => {
    create();
    expect(el.querySelector('.flow-tray')).toBeTruthy();
    expect(el.querySelector('.advancement-tile')).toBeNull();
    expect(el.querySelectorAll('.flow-tray__hollow').length).toBe(2);
  });

  describe('slot rules', () => {
    it.each(['Multiclass', 'Boost Proficiency'])('fills both slots with %s and refuses everything else', label => {
      create();
      click(addButton(label));
      const before = types();

      el.querySelectorAll<HTMLButtonElement>('.flow-catalogue__add').forEach(click);

      expect(types()).toEqual(before);
      expect(before.length).toBe(1);
      expect(el.querySelector('.flow-tray__count')?.textContent).toBe('2 of 2 slots used');
    });

    it('refuses Multiclass after a subclass upgrade, and says why', () => {
      create();
      click(addButton('Upgrade Subclass'));
      click(addButton('Multiclass'));

      expect(types()).toEqual(['UPGRADE_SUBCLASS']);
      expect(reasonFor('Multiclass')).toBe('Cannot be combined with Upgrade Subclass.');
    });

    it('refuses a subclass upgrade after Multiclass, and says why', () => {
      create();
      click(addButton('Multiclass'));
      click(addButton('Upgrade Subclass'));

      expect(types()).toEqual(['MULTICLASS']);
      expect(reasonFor('Upgrade Subclass')).toBe('Cannot be combined with Multiclass.');
    });

    it('refuses a two-slot option once one slot is used, and names what to remove', () => {
      create();
      click(addButton('Boost HP Max'));
      click(addButton('Multiclass'));

      expect(types()).toEqual(['GAIN_HP']);
      expect(reasonFor('Multiclass')).toBe('Needs both slots. Remove Boost HP Max to choose it.');
    });

    it('refuses a third advancement', () => {
      create();
      click(addButton('Boost HP Max'));
      click(addButton('Boost HP Max'));
      click(addButton('Boost Stress Max'));

      expect(types()).toEqual(['GAIN_HP', 'GAIN_HP']);
      expect(reasonFor('Boost Stress Max')).toBe('Both slots are used. Remove an advancement to choose another.');
    });
  });

  it('keeps a refused option in the tab order so its reason can be reached', () => {
    create();
    click(addButton('Boost HP Max'));

    expect(addButton('Multiclass').getAttribute('aria-disabled')).toBe('true');
    expect(addButton('Multiclass').disabled).toBe(false);
  });

  it('lists options with none left apart, with the reason and no way to add them', () => {
    create();
    const section = el.querySelector('.unavailable')!;

    expect(section.textContent).toContain('Boost Evasion');
    expect(section.textContent).toContain('All slots for this option are used');
    expect(addButton('Boost Evasion')).toBeNull();
  });

  it('gives a repeated option its own entry, each with its own step up', () => {
    create();
    click(addButton('Boost HP Max'));
    click(addButton('Boost HP Max'));

    expect(entries().map(e => e.querySelector('.flow-tray__detail')?.textContent)).toEqual([
      'Hit Points 6 → 7', 'Hit Points 7 → 8',
    ]);
  });

  it('keeps the traits of the entry that stays when the one before it is removed', () => {
    create([
      { type: 'BOOST_TRAITS', traits: ['AGILITY', 'STRENGTH'] },
      { type: 'BOOST_TRAITS', traits: ['PRESENCE', 'KNOWLEDGE'] },
    ]);

    click(removeButtons('Boost Traits')[0]);

    const checked = Array.from(entries()[0].querySelectorAll('.trait-checkbox'))
      .filter(row => row.querySelector('input')!.checked)
      .map(row => row.querySelector('.trait-checkbox__name')?.textContent);
    expect(checked).toEqual(['Presence', 'Knowledge']);
    expect(host.lastEmittedAdvancements).toEqual([{ type: 'BOOST_TRAITS', traits: ['PRESENCE', 'KNOWLEDGE'] }]);
  });

  it('clears an upgrade that depended on one that was removed', () => {
    create([
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 101 },
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 102 },
    ]);

    click(removeButtons('Upgrade Subclass')[0]);

    expect(host.lastEmittedAdvancements).toEqual([{ type: 'UPGRADE_SUBCLASS' }]);
  });

  it('leaves the first upgrade alone when the later one is removed', () => {
    create([
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 101 },
      { type: 'UPGRADE_SUBCLASS', subclassCardId: 102 },
    ]);

    click(removeButtons('Upgrade Subclass')[1]);

    expect(host.lastEmittedAdvancements).toEqual([{ type: 'UPGRADE_SUBCLASS', subclassCardId: 101 }]);
  });

  describe('focus', () => {
    beforeEach(() => {
      create();
      document.body.appendChild(fixture.nativeElement);
    });
    afterEach(() => (fixture.nativeElement as HTMLElement).remove());

    it('moves to an option that opens a panel in the tray', async () => {
      click(addButton('Boost Traits'));
      await fixture.whenStable();

      expect(document.activeElement?.textContent).toBe('Boost Traits');
      expect(document.activeElement?.closest('.flow-tray__entry')).toBeTruthy();
    });

    it('stays on the list for an option with nothing to set up', async () => {
      addButton('Boost HP Max').focus();
      click(addButton('Boost HP Max'));
      await fixture.whenStable();

      expect(document.activeElement).toBe(addButton('Boost HP Max'));
    });

    it('returns to the tray when an entry is removed', async () => {
      click(addButton('Boost HP Max'));
      click(removeButtons('Boost HP Max')[0]);
      await fixture.whenStable();

      expect(document.activeElement?.textContent).toBe('Your advancements');
    });
  });

  it.each<[AdvancementChoice[], string | null]>([
    [[], 'Choose your advancements to continue.'],
    [[{ type: 'GAIN_HP' }], 'Choose 1 more advancement to continue.'],
    [[{ type: 'MULTICLASS', subclassCardId: 7 }], 'Choose your new domain to continue.'],
    [[{ type: 'GAIN_HP' }, { type: 'GAIN_STRESS' }], null],
  ])('says what is missing from %o', (choices, expected) => {
    create(choices);
    expect(fixture.debugElement.children[0].injector.get(FLOW_STEP).missing()).toBe(expected);
  });

  describe('two picks of the same option', () => {
    const traitBox = (entry: Element, name: string) =>
      Array.from(entry.querySelectorAll('.trait-checkbox')).find(row => row.textContent?.includes(name))!.querySelector('input')!;

    it('does not let the second boost take a trait the first one has', () => {
      create([{ type: 'BOOST_TRAITS', traits: ['AGILITY', 'STRENGTH'] }, { type: 'BOOST_TRAITS' }]);
      const second = entries()[1];

      expect(traitBox(second, 'Agility').disabled).toBe(true);
      click(traitBox(second, 'Agility'));
      click(traitBox(second, 'Presence'));

      expect(host.lastEmittedAdvancements?.[1]).toEqual({ type: 'BOOST_TRAITS', traits: ['PRESENCE'] });
    });

    it('offers mastery in the second upgrade once the first takes specialization', () => {
      const owned = { id: 100, associatedClassId: 1, subclassPathName: 'Troubadour' };
      create([{ type: 'UPGRADE_SUBCLASS', subclassCardId: 101 }, { type: 'UPGRADE_SUBCLASS' }],
        h => h.characterSheet.set({ ...mockCharacterSheet, subclassCards: [owned as CharacterSheetView['subclassCards'][number]] }));

      click(entries()[1].querySelector<HTMLButtonElement>('.entity-select')!);

      expect(host.lastEmittedAdvancements).toEqual([
        { type: 'UPGRADE_SUBCLASS', subclassCardId: 101 }, { type: 'UPGRADE_SUBCLASS', subclassCardId: 102 },
      ]);
    });
  });

  describe('options that could never be finished', () => {
    const marked = (...names: string[]) => (h: TestHost) => {
      h.levelUpOptions.set({ ...mockLevelUpOptions, tierTransition: false, currentTier: 2, nextTier: 2 });
      h.characterSheet.set({
        ...mockCharacterSheet, traits: mockCharacterSheet.traits.map(t => ({ ...t, marked: names.includes(t.name) })),
      });
    };

    it('refuses Boost Traits without two unmarked traits, and says why', () => {
      create([], marked('Agility', 'Strength', 'Finesse', 'Instinct', 'Presence'));
      click(addButton('Boost Traits'));

      expect(types()).toEqual([]);
      expect(addButton('Boost Traits').getAttribute('aria-disabled')).toBe('true');
      expect(reasonFor('Boost Traits')).toBe('Needs two unmarked traits. You have one.');
    });

    it('allows one Boost Traits but not a second when only three traits are unmarked', () => {
      create([], marked('Agility', 'Strength', 'Finesse'));
      click(addButton('Boost Traits'));
      click(addButton('Boost Traits'));

      expect(types()).toEqual(['BOOST_TRAITS']);
      expect(reasonFor('Boost Traits')).toBe('Needs two more unmarked traits. You have one left.');
    });

    it('refuses Boost Experiences without two Experiences, and says why', () => {
      create([], h => {
        marked()(h);
        h.characterSheet.update(sheet => ({ ...sheet, experiences: [] }));
      });
      click(addButton('Boost Experiences'));

      expect(types()).toEqual([]);
      expect(reasonFor('Boost Experiences')).toBe('Needs two Experiences. You have none.');
    });
  });

  describe('a double-click', () => {
    /** A pointer click at a place and time, on whatever the page has put there by then. */
    function press(target: Element, at: { x: number; y: number; ms: number; detail?: number }): void {
      const event = new MouseEvent('click', {
        bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, detail: at.detail ?? 1,
      });
      Object.defineProperty(event, 'timeStamp', { value: at.ms });
      target.dispatchEvent(event);
      fixture.detectChanges();
    }

    beforeEach(() => {
      create();
      document.body.appendChild(fixture.nativeElement);
    });
    afterEach(() => (fixture.nativeElement as HTMLElement).remove());

    it('adds only the option it was aimed at, whatever has moved under the pointer', () => {
      press(addButton('Boost Traits'), { x: 900, y: 500, ms: 1000 });
      press(addButton('Boost HP Max'), { x: 901, y: 502, ms: 1150 });
      press(entries()[0].querySelector('.trait-checkbox input')!, { x: 900, y: 500, ms: 1300 });

      expect(types()).toEqual(['BOOST_TRAITS']);
      expect(entries()[0].querySelectorAll('input:checked').length).toBe(0);
    });

    it('removes only the entry it was aimed at', () => {
      press(addButton('Boost HP Max'), { x: 900, y: 500, ms: 1000 });
      press(addButton('Boost Stress Max'), { x: 900, y: 563, ms: 2000 });
      press(removeButtons('Boost HP Max')[0], { x: 800, y: 300, ms: 3000 });
      press(removeButtons('Boost Stress Max')[0], { x: 800, y: 300, ms: 3120 });

      expect(types()).toEqual(['GAIN_STRESS']);
    });

    it('does not hold up two options picked quickly on purpose', () => {
      press(addButton('Boost HP Max'), { x: 900, y: 500, ms: 1000 });
      press(addButton('Boost Stress Max'), { x: 900, y: 563, ms: 1090 });

      expect(types()).toEqual(['GAIN_HP', 'GAIN_STRESS']);
    });

    it('lets the same option be added again after a moment', () => {
      press(addButton('Boost HP Max'), { x: 900, y: 500, ms: 1000 });
      press(addButton('Boost HP Max'), { x: 900, y: 500, ms: 1600 });

      expect(types()).toEqual(['GAIN_HP', 'GAIN_HP']);
    });

    it('lets steady presses through, because an ignored one does not restart the wait', () => {
      press(addButton('Boost HP Max'), { x: 900, y: 500, ms: 1000 });
      press(addButton('Boost HP Max'), { x: 900, y: 500, ms: 1400 });
      expect(types()).toEqual(['GAIN_HP']);

      press(addButton('Boost HP Max'), { x: 900, y: 500, ms: 1800 });
      expect(types()).toEqual(['GAIN_HP', 'GAIN_HP']);
    });

    it('leaves the keyboard alone', () => {
      press(addButton('Boost HP Max'), { x: 0, y: 0, ms: 1000, detail: 0 });
      press(addButton('Boost HP Max'), { x: 0, y: 0, ms: 1050, detail: 0 });

      expect(types()).toEqual(['GAIN_HP', 'GAIN_HP']);
    });

    it('stops listening when the step closes', () => {
      press(addButton('Boost HP Max'), { x: 900, y: 500, ms: 1000 });
      fixture.destroy();
      const elsewhere = document.body.appendChild(document.createElement('button'));
      const clicked = vi.fn();
      elsewhere.addEventListener('click', clicked);
      const event = new MouseEvent('click', { bubbles: true, clientX: 900, clientY: 500, detail: 1 });
      Object.defineProperty(event, 'timeStamp', { value: 1100 });
      elsewhere.dispatchEvent(event);
      elsewhere.remove();

      expect(clicked).toHaveBeenCalled();
    });
  });
});
