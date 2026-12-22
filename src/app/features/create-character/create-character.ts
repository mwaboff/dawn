import { Component, signal, computed, ChangeDetectionStrategy, inject, OnInit, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { switchMap, of, map, tap, Observable } from 'rxjs';

import { StepNav } from '../../shared/components/step-nav/step-nav';
import { FlowFooter } from '../../shared/components/flow-footer/flow-footer';
import { FlowHeader } from '../../shared/components/flow-header/flow-header';
import { blockedReason, flowPosition } from '../../shared/utils/flow-steps.utils';
import { CharacterForm } from './components/character-form/character-form';
import { SubclassPathSelector } from '../../shared/components/subclass-path-selector/subclass-path-selector';
import { CardSelectionGrid } from '../../shared/components/card-selection-grid/card-selection-grid';
import { EntitySelectionGrid } from '../../shared/components/entity-selection-grid/entity-selection-grid';
import { CardSurfaceDirective } from '../../shared/directives/card-surface.directive';
import { CardSkeleton } from '../../shared/components/card-skeleton/card-skeleton';
import { EntitySkeleton } from '../../shared/components/entity-skeleton/entity-skeleton';
import { CardError } from '../../shared/components/card-error/card-error';
import { AncestrySelector, MixedAncestrySelection } from './components/ancestry-selector/ancestry-selector';
import { MartialStanceSelector, REQUIRED_STANCE_COUNT } from './components/martial-stance-selector/martial-stance-selector';
import { CHARACTER_TABS, CharacterSelections, Tab, TabId } from './models/create-character.model';
import { CardData } from '../../shared/components/daggerheart-card/daggerheart-card.model';
import { ClassService } from '../../shared/services/class.service';
import { SubclassService } from '../../shared/services/subclass.service';
import { AncestryService } from '../../shared/services/ancestry.service';
import { CommunityService } from '../../shared/services/community.service';
import { DomainService } from '../../shared/services/domain.service';
import { MartialStanceService } from '../../shared/services/martial-stance.service';
import { OpenCutCard } from '../../shared/directives/open-cut-card.directive';
import { PreferencesService } from '../../core/services/preferences.service';
import { mapMartialStanceToCardData } from '../../shared/mappers/martial-stance.mapper';
import { hasMartialStances } from '../character-sheet/utils/martial-stance-access.utils';
import { hasCompanionFeature } from '../character-sheet/utils/companion-access.utils';
import { hasWarlockResources } from '../character-sheet/utils/hf-class-resource-access.utils';
import { TraitSelector } from './components/trait-selector/trait-selector';
import { WeaponSection } from './components/equipment-selector/components/weapon-section/weapon-section';
import { ArmorSection } from './components/equipment-selector/components/armor-section/armor-section';
import { ExperienceSelector } from '../../shared/components/experience-selector/experience-selector';
import { ExperienceBonusAllocator } from './components/experience-bonus-allocator/experience-bonus-allocator';
import { StartingItems } from './components/starting-items/starting-items';
import { ReviewSection } from './components/review-section/review-section';
import { CompanionCreator } from './components/companion-creator/companion-creator';
import { TraitAssignments, TraitKey } from './models/trait.model';
import { DEFAULT_EXPERIENCE_COUNT, Experience, isExperienceComplete } from '../../shared/models/experience.model';
import { FLOW_STEP } from '../../shared/models/flow-step.model';
import { CharacterSheetService } from '../../core/services/character-sheet.service';
import { CompanionService } from '../../shared/services/companion.service';
import { CharacterSheetResponse, ModifierResponse, UpdateCharacterSheetRequest } from './models/character-sheet-api.model';
import { CompanionDraft } from './models/companion-draft.model';
import { assembleCharacterSheet } from './utils/character-sheet-assembler.utils';
import { toCreateCharacterSheetRequest } from './utils/character-sheet-submission.utils';
import { isCompanionDraftReady } from './utils/companion-draft.utils';
import { submitLabel } from './utils/submit-label.utils';
import { startingHeaderClasses, startingHeaderStats } from './utils/starting-header.utils';
import { cardStepPrompt } from './utils/card-step-prompt.utils';
import { StartingItem, areStartingItemsChosen, collectStartingItems, splitClassItems } from './utils/starting-items.utils';
import { StartingItemLootService } from './services/starting-item-loot.service';
import { stepsInvalidatedBy } from './utils/step-dependencies.utils';
import { SubmissionProgress, settleAll, settleInOrder } from './utils/submission-progress.utils';
import { SubmitError, parseSubmitError, partialSubmitError } from './models/submit-error.model';
import { SubclassFeatureResponse } from '../../shared/models/subclass-api.model';
import { sumFeatureModifier } from '../../shared/utils/feature-modifier.utils';

/** Favor held by a new character whose class grants the Favor economy. */
const STARTING_FAVOR = 3;

interface FeatureWithModifiers {
  modifiers?: readonly ModifierResponse[];
}

/** The Experiences worth saving, in the shape the API takes them. */
function namedExperiences(experiences: Experience[]): { description: string; modifier: number }[] {
  return experiences
    .filter(isExperienceComplete)
    .map(exp => ({ description: exp.name.trim(), modifier: exp.modifier! }));
}

@Component({
  selector: 'app-create-character',
  imports: [OpenCutCard, NgTemplateOutlet, FlowHeader, StepNav, FlowFooter, CharacterForm, SubclassPathSelector, CardSelectionGrid, EntitySelectionGrid, CardSurfaceDirective, CardSkeleton, EntitySkeleton, CardError, AncestrySelector, MartialStanceSelector, TraitSelector, WeaponSection, ArmorSection, ExperienceSelector, ExperienceBonusAllocator, StartingItems, ReviewSection, CompanionCreator],
  templateUrl: './create-character.html',
  styleUrl: './create-character.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateCharacter implements OnInit {
  private readonly classService = inject(ClassService);
  private readonly subclassService = inject(SubclassService);
  private readonly ancestryService = inject(AncestryService);
  private readonly communityService = inject(CommunityService);
  private readonly domainService = inject(DomainService);
  private readonly martialStanceService = inject(MartialStanceService);
  private readonly characterSheetService = inject(CharacterSheetService);
  private readonly companionService = inject(CompanionService);
  private readonly startingItemLoot = inject(StartingItemLootService);
  private readonly router = inject(Router);
  private readonly preferences = inject(PreferencesService);

  /** Gates the beta `EntityCard`-based renderers throughout this template -- see dawn beta-cards
   * work. `'classic'` (an explicit choice) must render byte-identical to today; `'beta'` is the default. */
  readonly sheetLayout = this.preferences.sheetLayout;
  /** Puts the page on the dark flow surface (`flow-surface.css`). Classic keeps the parchment. */
  readonly isBeta = computed(() => this.sheetLayout() === 'beta');

  readonly activeTab = signal<TabId>('class');
  private readonly activeStep = viewChild(FLOW_STEP);
  private readonly selectedCards = signal<Partial<Record<TabId, CardData>>>({});
  private readonly completedStepsSignal = signal<Set<TabId>>(new Set());

  readonly completedSteps = this.completedStepsSignal.asReadonly();

  readonly classCards = signal<CardData[]>([]);
  readonly classCardsLoading = signal(true);
  readonly classCardsError = signal(false);

  readonly subclassCards = signal<CardData[]>([]);
  readonly subclassCardsLoading = signal(false);
  readonly subclassCardsError = signal(false);
  private lastLoadedClassId: number | null = null;

  readonly ancestryCards = signal<CardData[]>([]);
  readonly ancestryCardsLoading = signal(false);
  readonly ancestryCardsError = signal(false);

  readonly communityCards = signal<CardData[]>([]);
  readonly communityCardsLoading = signal(false);
  readonly communityCardsError = signal(false);

  readonly domainCards = signal<CardData[]>([]);
  readonly domainCardsLoading = signal(false);
  readonly domainCardsError = signal(false);
  readonly selectedDomainCards = signal<CardData[]>([]);
  private lastLoadedDomainSubclassId: number | null = null;

  readonly martialStanceCards = signal<CardData[]>([]);
  readonly martialStanceCardsLoading = signal(false);
  readonly martialStanceCardsError = signal(false);
  readonly selectedMartialStances = signal<CardData[]>([]);

  readonly traitAssignments = signal<TraitAssignments | null>(null);
  readonly requiredExperienceCount = DEFAULT_EXPERIENCE_COUNT;
  readonly experienceAssignments = signal<Experience[]>([]);
  readonly selectedPrimaryWeapon = signal<CardData | null>(null);
  readonly selectedSecondaryWeapon = signal<CardData | null>(null);
  readonly selectedArmor = signal<CardData | null>(null);
  readonly startingPotion = signal<StartingItem | null>(null);
  readonly startingClassItem = signal<string | null>(null);

  readonly characterName = signal('');
  readonly characterPronouns = signal('');
  readonly submitting = signal(false);
  readonly submitError = signal<SubmitError | null>(null);
  /** Creating a character takes several calls; a retry must resume, not create a second one. */
  private readonly submission = new SubmissionProgress();
  readonly createdSheetId = signal<number | null>(null);
  /**
   * Holds the player on Review while saving, and once the character exists: from then on only the
   * remaining details can be saved, so changing another step would look like it worked.
   */
  readonly stepsLocked = computed(() => this.submitting() || this.createdSheetId() !== null);
  readonly mixedAncestrySelection = signal<MixedAncestrySelection | null>(null);

  readonly selectedClassCard = computed(() => this.selectedCards()['class']);
  readonly selectedSubclassCard = computed(() => this.selectedCards()['subclass']);
  readonly selectedAncestryCard = computed(() => this.selectedCards()['ancestry']);
  readonly selectedCommunityCard = computed(() => this.selectedCards()['community']);

  readonly classItemOptions = computed(() =>
    splitClassItems(this.selectedClassCard()?.metadata?.['startingClassItems'] as string | undefined),
  );
  readonly startingItems = computed(() => collectStartingItems(this.startingPotion(), this.startingClassItem()));

  readonly subclassHasMagicAccess = computed(() =>
    this.selectedSubclassCard()?.metadata?.['spellcastingTrait'] != null,
  );

  /**
   * True when the selected subclass grants "Stance Fighter" (Martial Artist's foundation
   * feature). Reuses `hasMartialStances` -- the same predicate the character sheet uses to show
   * the martial-stance panel -- rather than duplicating the feature-name check here. The
   * predicate expects an array of subclass-card-shaped objects with a `features` array; the
   * cast below satisfies that shape from the subclass `CardData`'s raw feature metadata without
   * introducing a second copy of the rule.
   */
  readonly showMartialStanceStep = computed<boolean>(() => {
    const subclass = this.selectedSubclassCard();
    if (!subclass) return false;
    const features = subclass.metadata?.['features'] as SubclassFeatureResponse[] | undefined;
    return hasMartialStances([{ features }] as Parameters<typeof hasMartialStances>[0]);
  });

  /**
   * True when the selected subclass grants the Beastbound Ranger's "Companion" foundation
   * feature. Reuses `hasCompanionFeature` -- the same predicate the character sheet and level-up
   * flow use -- via the same "wrap the raw feature array and cast" approach `showMartialStanceStep`
   * above already uses to bridge `CardData.metadata['features']`'s shape to the utility's expected
   * subclass-card shape.
   */
  readonly showCompanionStep = computed<boolean>(() => {
    const subclass = this.selectedSubclassCard();
    if (!subclass) return false;
    const features = subclass.metadata?.['features'] as SubclassFeatureResponse[] | undefined;
    return hasCompanionFeature([{ features }] as Parameters<typeof hasCompanionFeature>[0]);
  });

  readonly companionDraft = signal<CompanionDraft | null>(null);

  private static readonly CREATION_BASE_DOMAIN_CARDS = 2;

  readonly bonusDomainCardSlots = computed<number>(() => {
    const subclass = this.selectedSubclassCard();
    const features = subclass?.metadata?.['features'] as SubclassFeatureResponse[] | undefined;
    return sumFeatureModifier(features, 'BONUS_DOMAIN_CARD_SELECTIONS');
  });

  readonly domainCardMaxSelections = computed<number>(() =>
    CreateCharacter.CREATION_BASE_DOMAIN_CARDS + this.bonusDomainCardSlots(),
  );

  /** Beta's `EntitySelectionGrid` requires a specific accessible name for its selection group;
   * the count varies with `domainCardMaxSelections` (2, or more with a bonus-slot subclass). */
  readonly domainCardsAriaLabel = computed(() => `Choose ${this.domainCardMaxSelections()} domain cards`);

  readonly experienceBonusAllocations = signal<number[]>([]);

  readonly effectiveExperiences = computed<Experience[]>(() => {
    const allocations = this.experienceBonusAllocations();
    return this.experienceAssignments().map((exp, i) => ({
      name: exp.name,
      modifier: (exp.modifier ?? 0) + (allocations[i] ?? 0),
    }));
  });

  readonly experienceBonusPoints = computed<number>(() => {
    const sourceFeatures: FeatureWithModifiers[] = [];
    const subclass = this.selectedSubclassCard();
    const ancestry = this.selectedAncestryCard();
    const community = this.selectedCommunityCard();
    const subFeatures = subclass?.metadata?.['features'] as SubclassFeatureResponse[] | undefined;
    const ancFeatures = ancestry?.metadata?.['features'] as FeatureWithModifiers[] | undefined;
    const comFeatures = community?.metadata?.['features'] as FeatureWithModifiers[] | undefined;
    if (subFeatures) sourceFeatures.push(...subFeatures);
    if (ancFeatures) sourceFeatures.push(...ancFeatures);
    if (comFeatures) sourceFeatures.push(...comFeatures);
    for (const card of this.selectedDomainCards()) {
      const dcFeatures = card.metadata?.['features'] as FeatureWithModifiers[] | undefined;
      if (dcFeatures) sourceFeatures.push(...dcFeatures);
    }
    return sumFeatureModifier(sourceFeatures, 'BONUS_EXPERIENCE_MODIFIER');
  });

  readonly tabs = computed<Tab[]>(() => {
    const showBonuses = this.experienceBonusPoints() > 0;
    const showMartialStances = this.showMartialStanceStep();
    const showCompanion = this.showCompanionStep();
    return CHARACTER_TABS.filter(t =>
      (showBonuses || t.id !== 'bonuses') &&
      (showMartialStances || t.id !== 'martial-stances') &&
      (showCompanion || t.id !== 'companion'),
    );
  });

  readonly unfinishedStepIds = computed(() =>
    new Set<string>(this.tabs().filter(t => !this.completedSteps().has(t.id)).map(t => t.id)),
  );

  readonly position = computed(() => flowPosition(this.tabs(), this.activeTab(), this.unfinishedStepIds()));
  /** What the step on screen still needs, in its own words. Null once it is complete. */
  readonly missingText = computed(() => {
    const step = this.activeStep();
    if (step) return step.missing();
    if (this.completedSteps().has(this.activeTab())) return null;
    return cardStepPrompt(this.activeTab(), this.selectedDomainCards().length, this.domainCardMaxSelections());
  });
  /** Beta asks for a name on Review instead of letting the server refuse a blank one. Not once the
   * character exists: the name is locked by then, and only the remaining details are left to save. */
  readonly nameMissing = computed(() =>
    this.activeTab() === 'review' && this.createdSheetId() === null && this.characterName().trim() === '',
  );
  readonly footerText = computed(() =>
    blockedReason(this.position(), this.missingText())
      ?? (this.nameMissing() ? 'Give your character a name to create it.' : null),
  );
  private readonly characterForm = viewChild(CharacterForm);
  readonly submitLabel = computed(() => submitLabel(this.submitting(), this.createdSheetId()));

  /** Null for a class without the Favor economy. */
  readonly startingFavor = computed(() => {
    const classCard = this.selectedClassCard();
    if (!classCard) return null;
    const { id, name, features } = classCard;
    return hasWarlockResources([{ id, name, classFeatures: features }]) ? STARTING_FAVOR : null;
  });

  readonly headerStats = computed(() => startingHeaderStats({
    classCard: this.selectedClassCard(),
    subclassCard: this.selectedSubclassCard(),
    ancestryCard: this.selectedAncestryCard(),
    communityCard: this.selectedCommunityCard(),
    traits: this.traitAssignments(),
    primaryWeapon: this.selectedPrimaryWeapon(),
    secondaryWeapon: this.selectedSecondaryWeapon(),
    armor: this.selectedArmor(),
    armorSettled: this.completedSteps().has('starting-armor'),
  }));
  readonly headerClasses = computed(() => startingHeaderClasses(this.selectedClassCard(), this.selectedSubclassCard()));
  readonly headerLineage = computed(() =>
    [this.selectedAncestryCard()?.name, this.selectedCommunityCard()?.name].filter(Boolean).join(', '),
  );

  readonly characterSelections = computed<CharacterSelections>(() => {
    const cards = this.selectedCards();
    const domainCardNames = this.selectedDomainCards();
    return {
      class: cards['class']?.name,
      subclass: cards['subclass']?.name,
      domains: cards['subclass']?.subtitleSecondary,
      ancestry: cards['ancestry']?.name,
      community: cards['community']?.name,
      traits: this.formatTraitSummary(),
      weapon: this.formatWeaponSummary(),
      armor: this.selectedArmor()?.name,
      domainCards: domainCardNames.length > 0 ? domainCardNames.map(c => c.name).join(', ') : undefined,
    };
  });

  ngOnInit(): void {
    this.loadClassCards();
  }

  onTabSelected(tabId: TabId): void {
    if (this.stepsLocked()) return;
    if (this.isTabReachable(tabId)) {
      this.activeTab.set(tabId);
      if (tabId === 'subclass') {
        this.loadSubclassCards();
      }
      if (tabId === 'martial-stances') {
        this.loadMartialStanceCards();
      }
      if (tabId === 'ancestry') {
        this.loadAncestryCards();
      }
      if (tabId === 'community') {
        this.loadCommunityCards();
      }
      if (tabId === 'companion') {
        this.updateCompanionStep();
      }
      if (tabId === 'starting-weapon') {
        this.markStepComplete('starting-weapon');
      }
      if (tabId === 'starting-armor') {
        this.updateItemsStep();
      }
      if (tabId === 'domain-cards') {
        this.loadDomainCards();
      }
      if (tabId === 'review') {
        this.markStepComplete('review');
      }
    }
  }

  onCardClicked(card: CardData): void {
    const currentTab = this.activeTab();
    const isDeselecting = this.selectedCards()[currentTab]?.id === card.id;

    if (isDeselecting) {
      this.clearStep(currentTab);
    } else {
      if (currentTab === 'ancestry') this.mixedAncestrySelection.set(null);
      this.selectedCards.update(cards => ({ ...cards, [currentTab]: card }));
      this.markStepComplete(currentTab);
    }

    this.clearDependentSteps(currentTab);
    if (currentTab === 'subclass' && !isDeselecting) this.dropUnusableWeapons();
    if (currentTab === 'class') {
      this.startingClassItem.set(null);
      if (this.completedStepsSignal().has('starting-armor')) this.updateItemsStep();
    }
  }

  onMixedAncestrySelected(selection: MixedAncestrySelection): void {
    this.mixedAncestrySelection.set(selection);
    const tempCard: CardData = {
      id: -1,
      name: `${selection.ancestry1.name} / ${selection.ancestry2.name}`,
      description: `A blend of ${selection.ancestry1.name} and ${selection.ancestry2.name} heritage.`,
      cardType: 'ancestry',
      features: [selection.feature1, selection.feature2],
      metadata: {
        isMixed: true,
        features: [selection.feature1Raw, selection.feature2Raw].filter(f => f !== undefined),
      },
    };
    this.selectedCards.set({ ...this.selectedCards(), ancestry: tempCard });
    this.markStepComplete('ancestry');
    this.clearDependentSteps('ancestry');
  }

  onAncestryDeselected(): void {
    this.clearStep('ancestry');
    this.clearDependentSteps('ancestry');
  }

  loadSubclassCards(): void {
    const classCard = this.selectedCards()['class'];
    if (!classCard) return;

    const classId = classCard.id;

    if (classId === this.lastLoadedClassId && this.subclassCards().length > 0) {
      // Another class's request may have set these; its response is ignored once it is deselected.
      this.subclassCardsLoading.set(false);
      this.subclassCardsError.set(false);
      return;
    }

    this.subclassCardsLoading.set(true);
    this.subclassCardsError.set(false);

    this.subclassService.getSubclasses(classId).subscribe({
      next: (cards) => {
        if (this.selectedClassCard()?.id !== classId) return;
        this.subclassCards.set(cards);
        this.subclassCardsLoading.set(false);
        this.lastLoadedClassId = classId;
      },
      error: () => {
        if (this.selectedClassCard()?.id !== classId) return;
        this.subclassCardsError.set(true);
        this.subclassCardsLoading.set(false);
      },
    });
  }

  loadAncestryCards(): void {
    if (this.ancestryCards().length > 0) {
      return;
    }

    this.ancestryCardsLoading.set(true);
    this.ancestryCardsError.set(false);

    this.ancestryService.getAncestries().subscribe({
      next: (cards) => {
        this.ancestryCards.set(cards);
        this.ancestryCardsLoading.set(false);
      },
      error: () => {
        this.ancestryCardsError.set(true);
        this.ancestryCardsLoading.set(false);
      },
    });
  }

  loadCommunityCards(): void {
    if (this.communityCards().length > 0) {
      return;
    }

    this.communityCardsLoading.set(true);
    this.communityCardsError.set(false);

    this.communityService.getCommunities().subscribe({
      next: (cards) => {
        this.communityCards.set(cards);
        this.communityCardsLoading.set(false);
      },
      error: () => {
        this.communityCardsError.set(true);
        this.communityCardsLoading.set(false);
      },
    });
  }

  loadDomainCards(): void {
    const subclass = this.selectedCards()['subclass'];
    if (!subclass) return;

    const subclassId = subclass.id;
    if (subclassId === this.lastLoadedDomainSubclassId && this.domainCards().length > 0) {
      return;
    }

    const domainNames = (subclass.metadata?.['domainNames'] as string[]) ?? [];
    if (domainNames.length === 0) return;

    this.domainCardsLoading.set(true);
    this.domainCardsError.set(false);

    this.domainService.getDomainCardsForNames(domainNames, [1]).subscribe({
      next: (cards) => {
        if (this.selectedSubclassCard()?.id !== subclassId) return;
        this.domainCards.set(cards);
        this.domainCardsLoading.set(false);
        this.lastLoadedDomainSubclassId = subclassId;
      },
      error: () => {
        if (this.selectedSubclassCard()?.id !== subclassId) return;
        this.domainCardsError.set(true);
        this.domainCardsLoading.set(false);
      },
    });
  }

  loadMartialStanceCards(): void {
    if (this.martialStanceCards().length > 0) {
      return;
    }

    this.martialStanceCardsLoading.set(true);
    this.martialStanceCardsError.set(false);

    this.martialStanceService.getAllMartialStances().subscribe({
      next: (stances) => {
        this.martialStanceCards.set(stances.map(mapMartialStanceToCardData));
        this.martialStanceCardsLoading.set(false);
      },
      error: () => {
        this.martialStanceCardsError.set(true);
        this.martialStanceCardsLoading.set(false);
      },
    });
  }

  onMartialStancesSelected(cards: CardData[]): void {
    this.selectedMartialStances.set(cards);
    this.setStepComplete('martial-stances', cards.length === REQUIRED_STANCE_COUNT);
  }

  onCompanionDraftChanged(draft: CompanionDraft | null): void {
    this.companionDraft.set(draft);
    this.updateCompanionStep();
  }

  /** Skipping is fine, so without a draft a visit is enough. A started companion has to be finished. */
  private updateCompanionStep(): void {
    const draft = this.companionDraft();
    this.setStepComplete('companion', !draft || (isCompanionDraftReady(draft) && !draft.hasInvalidValues));
  }

  onDomainCardsSelected(cards: CardData[]): void {
    this.selectedDomainCards.set(cards);
    this.setStepComplete('domain-cards', cards.length === this.domainCardMaxSelections());
    this.clearDependentSteps('domain-cards');
  }

  onWeaponSelected(selection: { primary: CardData | null; secondary: CardData | null }): void {
    this.selectedPrimaryWeapon.set(selection.primary);
    this.selectedSecondaryWeapon.set(selection.secondary);
    this.markStepComplete('starting-weapon');
  }

  onArmorSelected(armor: CardData | null): void {
    this.selectedArmor.set(armor);
    this.updateItemsStep();
  }

  onStartingPotionSelected(potion: StartingItem): void {
    this.startingPotion.set(potion);
    this.updateItemsStep();
  }

  onStartingClassItemSelected(item: string | null): void {
    this.startingClassItem.set(item);
    this.updateItemsStep();
  }

  /** Armor is optional, so only the potion and class item decide whether the step is done. */
  private updateItemsStep(): void {
    this.setStepComplete(
      'starting-armor',
      areStartingItemsChosen(this.startingPotion(), this.startingClassItem(), this.classItemOptions()),
    );
  }

  onExperienceBonusesChanged(allocations: number[]): void {
    this.experienceBonusAllocations.set(allocations);
    const used = allocations.reduce((s, n) => s + n, 0);
    this.setStepComplete('bonuses', used === this.experienceBonusPoints() && used > 0);
  }

  onExperiencesChanged(experiences: Experience[]): void {
    const previous = this.experienceAssignments();
    this.experienceAssignments.set(experiences);
    this.setStepComplete('experiences', experiences.filter(isExperienceComplete).length >= DEFAULT_EXPERIENCE_COUNT);

    // Bonuses are allocated by position, so they survive a rename but not a row being added,
    // removed, completed or emptied.
    const sameRows =
      previous.length === experiences.length &&
      experiences.every((exp, i) => isExperienceComplete(exp) === isExperienceComplete(previous[i]));
    if (!sameRows) this.clearDependentSteps('experiences');
  }

  onTraitsChanged(assignments: TraitAssignments): void {
    this.traitAssignments.set(assignments);
    this.setStepComplete('traits', Object.values(assignments).every((v) => v !== null));
  }

  private formatTraitSummary(): string | undefined {
    const assignments = this.traitAssignments();
    if (!assignments) return undefined;
    const entries = Object.entries(assignments).filter(([, v]) => v !== null) as [TraitKey, number][];
    if (entries.length === 0) return undefined;
    const abbrevs: Record<TraitKey, string> = {
      agility: 'AGI',
      strength: 'STR',
      finesse: 'FIN',
      instinct: 'INS',
      presence: 'PRE',
      knowledge: 'KNO',
    };
    return entries
      .map(([key, val]) => `${abbrevs[key]} ${val > 0 ? '+' : ''}${val}`)
      .join(', ');
  }

  private formatWeaponSummary(): string | undefined {
    const primary = this.selectedPrimaryWeapon();
    if (!primary) return undefined;
    const weapons = [primary.name];
    const secondary = this.selectedSecondaryWeapon();
    if (secondary) weapons.push(secondary.name);
    return weapons.join(' + ');
  }

  goToName(): void {
    this.characterForm()?.focusName();
  }

  onCharacterNameChanged(name: string): void {
    this.characterName.set(name);
  }

  onCharacterPronounsChanged(pronouns: string): void {
    this.characterPronouns.set(pronouns);
  }

  onSubmitCharacter(): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.submitError.set(null);

    this.resolveAncestryCard().pipe(
      switchMap(ancestryCard => this.submission.once('sheet', () =>
        this.resolveStartingItems().pipe(switchMap(itemIds => this.createSheet(ancestryCard, itemIds))),
      )),
      tap(sheet => this.createdSheetId.set(sheet.id)),
      switchMap(sheet => settleInOrder([
        this.createExperiences(sheet),
        this.createCompanionFromDraft(sheet),
        this.applyStartingResources(sheet),
      ]).pipe(map(() => sheet))),
    ).subscribe({
      next: (sheet) => {
        this.submitting.set(false);
        this.router.navigate(['/character', sheet.id]);
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        this.submitError.set(
          this.createdSheetId() === null ? parseSubmitError(err) : partialSubmitError(err, this.unsavedDetails()),
        );
      },
    });
  }

  private unsavedDetails(): string[] {
    const unsaved = namedExperiences(this.effectiveExperiences())
      .filter((_, i) => !this.submission.has(`experience:${i}`))
      .map(exp => `Experience: ${exp.description}`);

    const draft = this.companionDraft();
    if (isCompanionDraftReady(draft)) {
      const { name } = draft.payload;
      if (!this.submission.has('companion')) {
        unsaved.push(`Companion: ${name}`);
      } else {
        unsaved.push(
          ...namedExperiences(draft.experiences)
            .filter((_, i) => !this.submission.has(`companion-experience:${i}`))
            .map(exp => `Experience for ${name}: ${exp.description}`),
        );
      }
    }

    if (!this.submission.has('resources')) {
      const { knownMartialStanceIds, favor } = this.startingResources();
      if (knownMartialStanceIds) unsaved.push('Martial stances');
      if (favor !== undefined) unsaved.push(`Starting Favor: ${favor}`);
    }
    return unsaved;
  }

  private resolveAncestryCard(): Observable<CardData> {
    const mixed = this.mixedAncestrySelection();
    if (!mixed) return of(this.selectedAncestryCard()!);

    const featureIds: [number, number] = [mixed.feature1.id!, mixed.feature2.id!];
    // Keyed by its features: the player may forge a different mix before retrying.
    return this.submission.once(`ancestry:${featureIds.join('-')}`, () =>
      this.ancestryService.createMixedAncestry({
        name: `${mixed.ancestry1.name} / ${mixed.ancestry2.name}`,
        description: `A blend of ${mixed.ancestry1.name} and ${mixed.ancestry2.name} heritage.`,
        expansionId: mixed.expansionId,
        featureIds,
      }),
    );
  }

  /** Resolved before the sheet exists so the create request carries the whole inventory at once. */
  private resolveStartingItems(): Observable<number[]> {
    return settleAll(
      this.startingItems().map(item =>
        this.submission.once(`item:${item.name}`, () => this.startingItemLoot.resolveLootId(item)),
      ),
    );
  }

  private createSheet(ancestryCard: CardData, itemIds: number[]): Observable<CharacterSheetResponse> {
    const characterData = assembleCharacterSheet({
      name: this.characterName(),
      pronouns: this.characterPronouns(),
      classCard: this.selectedClassCard()!,
      subclassCard: this.selectedSubclassCard()!,
      ancestryCard,
      communityCard: this.selectedCommunityCard()!,
      traits: this.traitAssignments()!,
      primaryWeapon: this.selectedPrimaryWeapon(),
      secondaryWeapon: this.selectedSecondaryWeapon(),
      armor: this.selectedArmor(),
      experiences: this.effectiveExperiences(),
      domainCards: this.selectedDomainCards(),
      itemIds,
    });
    return this.characterSheetService.createCharacterSheet(toCreateCharacterSheetRequest(characterData));
  }

  private createExperiences(sheet: CharacterSheetResponse): Observable<unknown> {
    return settleAll(
      namedExperiences(this.effectiveExperiences()).map((exp, i) =>
        this.submission.once(`experience:${i}`, () =>
          this.characterSheetService.createExperience({ characterSheetId: sheet.id, ...exp }),
        ),
      ),
    );
  }

  /** Creates the companion drafted in the (skippable) Companion step, plus its Experiences. */
  private createCompanionFromDraft(sheet: CharacterSheetResponse): Observable<unknown> {
    const draft = this.companionDraft();
    if (!isCompanionDraftReady(draft)) return of(undefined);

    return this.submission.once('companion', () =>
      this.companionService.createCompanion({ ...draft.payload, characterSheetId: sheet.id }),
    ).pipe(
      switchMap(companion =>
        settleAll(
          namedExperiences(draft.experiences).map((exp, i) =>
            this.submission.once(`companion-experience:${i}`, () =>
              this.characterSheetService.createExperience({ companionId: companion.id, ...exp }),
            ),
          ),
        ),
      ),
    );
  }

  /**
   * `CreateCharacterSheetRequest` has no field for known martial stances or Favor, so both are set
   * through a follow-up sheet update.
   */
  private applyStartingResources(sheet: CharacterSheetResponse): Observable<unknown> {
    const update = this.startingResources();
    if (Object.keys(update).length === 0) return of(undefined);
    return this.submission.once('resources', () => this.characterSheetService.updateCharacterSheet(sheet.id, update));
  }

  private startingResources(): Pick<UpdateCharacterSheetRequest, 'knownMartialStanceIds' | 'favor'> {
    const update: UpdateCharacterSheetRequest = {};

    const stances = this.selectedMartialStances();
    if (stances.length === REQUIRED_STANCE_COUNT) {
      update.knownMartialStanceIds = stances.map(c => c.id);
    }

    const favor = this.startingFavor();
    if (favor !== null) update.favor = favor;
    return update;
  }

  private loadClassCards(): void {
    this.classCardsLoading.set(true);
    this.classCardsError.set(false);

    this.classService.getClasses().subscribe({
      next: (cards) => {
        this.classCards.set(cards);
        this.classCardsLoading.set(false);
      },
      error: () => {
        this.classCardsError.set(true);
        this.classCardsLoading.set(false);
      },
    });
  }

  private markStepComplete(tabId: TabId): void {
    this.setStepComplete(tabId, true);
  }

  private setStepComplete(tabId: TabId, complete: boolean): void {
    const updated = new Set(this.completedStepsSignal());
    if (complete) {
      updated.add(tabId);
    } else {
      updated.delete(tabId);
    }
    this.completedStepsSignal.set(updated);
  }

  private clearDependentSteps(changed: TabId): void {
    stepsInvalidatedBy(changed).forEach(step => this.clearStep(step));
  }

  private clearStep(step: TabId): void {
    this.setStepComplete(step, false);
    this.selectedCards.update(cards => {
      const remaining = { ...cards };
      delete remaining[step];
      return remaining;
    });

    switch (step) {
      case 'ancestry':
        this.mixedAncestrySelection.set(null);
        break;
      case 'companion':
        this.companionDraft.set(null);
        break;
      case 'martial-stances':
        this.selectedMartialStances.set([]);
        break;
      case 'domain-cards':
        this.selectedDomainCards.set([]);
        this.domainCards.set([]);
        this.domainCardsLoading.set(false);
        this.domainCardsError.set(false);
        this.lastLoadedDomainSubclassId = null;
        break;
      case 'bonuses':
        this.experienceBonusAllocations.set([]);
        break;
    }
  }

  /**
   * Magic weapons need a Spellcast trait. Reopens the weapon step when one is dropped, so the
   * player chooses a replacement instead of silently starting without a weapon.
   */
  private dropUnusableWeapons(): void {
    if (this.subclassHasMagicAccess()) return;

    const isMagic = (weapon: CardData | null) => weapon?.metadata?.['damageType'] === 'MAGIC';
    if (isMagic(this.selectedPrimaryWeapon())) {
      // The weapon step only offers a secondary alongside a primary, so they go together.
      this.selectedPrimaryWeapon.set(null);
      this.selectedSecondaryWeapon.set(null);
    } else if (isMagic(this.selectedSecondaryWeapon())) {
      this.selectedSecondaryWeapon.set(null);
    } else {
      return;
    }
    this.setStepComplete('starting-weapon', false);
  }

  private isTabReachable(tabId: TabId): boolean {
    const tabs = this.tabs();
    const targetIndex = tabs.findIndex((t) => t.id === tabId);
    const currentIndex = tabs.findIndex((t) => t.id === this.activeTab());

    if (targetIndex <= currentIndex) return true;

    for (let i = 0; i < targetIndex; i++) {
      if (!this.completedStepsSignal().has(tabs[i].id)) return false;
    }
    return true;
  }
}
