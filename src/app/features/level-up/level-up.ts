import { Component, OnInit, ChangeDetectionStrategy, inject, signal, computed, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, concat, forkJoin, of, switchMap, tap, throwError, map, toArray, Observable } from 'rxjs';

import { CharacterSheetService } from '../../core/services/character-sheet.service';
import { AuthService } from '../../core/services/auth.service';
import { OpenCutCard } from '../../shared/directives/open-cut-card.directive';
import { PreferencesService } from '../../core/services/preferences.service';
import { CompanionService } from '../../shared/services/companion.service';
import { CharacterSheetResponse } from '../create-character/models/character-sheet-api.model';
import { mapToCharacterSheetView } from '../character-sheet/utils/character-sheet-view.mapper';
import { CharacterSheetView } from '../character-sheet/models/character-sheet-view.model';
import {
  LevelUpOptionsResponse,
  AdvancementChoice,
  DomainAccess,
  DomainCardTradeRequest,
  TradeDisplayPair,
  TradeReviewPair,
  CompanionTrainingEligibility,
  CompanionTrainingSelection,
  CompanionExperienceGrant,
} from './models/level-up-api.model';
import { LevelUpTab, LevelUpTabId, LevelUpTabKind } from './models/level-up.model';
import { computeVisibleTabs, unfinishedSteps } from './utils/level-up-steps.utils';
import { assembleLevelUpRequest } from './utils/level-up-request-assembler.utils';
import { areAdvancementsComplete, countOfType } from './utils/advancement-selection.utils';
import { effectiveDomainAccess, isCardWithinAccess } from './utils/domain-access.utils';
import { assignDomainCards, extraCardCapNotice } from './utils/domain-card-assignment.utils';
import { canEquipTradeIn, loadoutFit } from './utils/loadout-limit.utils';
import { submitLabel } from './utils/submit-label.utils';
import { LevelUpPreview, hopeSlotsFromCompanions, previewLevelUp } from './utils/level-up-preview.utils';
import { levelUpHeaderStats, lineageOf } from './utils/level-up-header.utils';
import { countBonusSlotsFromAdvancements } from './utils/bonus-domain-card.utils';
import { acquiresMartialStances } from './utils/acquires-martial-stances.utils';
import { acquiresCompanionFeature } from './utils/acquires-companion-feature.utils';
import { companionTrainingBonusPicks } from './utils/companion-training-bonus.utils';
import { CardData } from '../../shared/components/daggerheart-card/daggerheart-card.model';
import { SubclassService } from '../../shared/services/subclass.service';
import { MartialStanceService } from '../../shared/services/martial-stance.service';
import { mapMartialStanceToCardData } from '../../shared/mappers/martial-stance.mapper';
import { hasMartialStances } from '../character-sheet/utils/martial-stance-access.utils';
import { hasCompanionFeature } from '../character-sheet/utils/companion-access.utils';
import { tierForLevel } from '../../shared/utils/tier.utils';
import { CompanionApiResponse, CreateCompanionRequest, UpdateCompanionRequest } from '../../shared/models/companion-api.model';
import { Experience, isExperienceComplete } from '../../shared/models/experience.model';
import { COMPANION_FORM_DEFAULTS } from '../character-sheet/components/companion-panel/components/companion-form-modal/companion-form.schema';
import { FLOW_STEP } from '../../shared/models/flow-step.model';
import { COMPANION_TRAINING_LABELS } from '../character-sheet/components/companion-panel/components/companion-training-list/companion-training-list.model';

import { StepNav } from '../../shared/components/step-nav/step-nav';
import { FlowFooter } from '../../shared/components/flow-footer/flow-footer';
import { FlowHeader } from '../../shared/components/flow-header/flow-header';
import { blockedReason, flowPosition } from '../../shared/utils/flow-steps.utils';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { TierAchievementsStep, CompanionExperienceTarget } from './components/tier-achievements-step/tier-achievements-step';
import { AdvancementsStep } from './components/advancements-step/advancements-step';
import { CompanionStep, CompanionStepSelection } from './components/companion-step/companion-step';
import { MartialStanceStep } from './components/martial-stance-step/martial-stance-step';
import { TrainingStep } from './components/training-step/training-step';
import { DomainCardStep } from './components/domain-card-step/domain-card-step';
import { DomainTradeStep, TradeRow } from './components/domain-trade-step/domain-trade-step';
import { LevelUpReview, CompanionReviewEntry } from './components/level-up-review/level-up-review';

type SavedExperience = Experience & { id: number };

interface SavedCompanion {
  id: number;
  payload: CreateCompanionRequest;
  experiences: SavedExperience[];
}

@Component({
  selector: 'app-level-up',
  imports: [
    OpenCutCard,
    FlowHeader, StepNav, FlowFooter, ConfirmDialog, TierAchievementsStep, AdvancementsStep, CompanionStep, MartialStanceStep,
    TrainingStep, DomainCardStep, DomainTradeStep, LevelUpReview, NgTemplateOutlet,
  ],
  templateUrl: './level-up.html',
  styleUrl: './level-up.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelUp implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly characterSheetService = inject(CharacterSheetService);
  private readonly authService = inject(AuthService);
  private readonly subclassService = inject(SubclassService);
  private readonly martialStanceService = inject(MartialStanceService);
  private readonly companionService = inject(CompanionService);
  readonly sheetLayout = inject(PreferencesService).sheetLayout;

  /** Puts the page on the dark flow surface (`flow-surface.css`). Classic keeps the parchment. */
  readonly isBeta = computed(() => this.sheetLayout() === 'beta');

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly characterSheet = signal<CharacterSheetView | null>(null);
  private readonly rawSheet = signal<CharacterSheetResponse | null>(null);
  readonly levelUpOptions = signal<LevelUpOptionsResponse | null>(null);
  private readonly activeCompanions = signal<CompanionApiResponse[]>([]);

  readonly activeTab = signal<LevelUpTabId>('advancements');
  private readonly activeStep = viewChild(FLOW_STEP);
  /** What the step on screen still needs, in its own words. Null once it is complete. */
  readonly missingText = computed(() => this.activeStep()?.missing() ?? null);
  private readonly completedStepsSignal = signal<Set<LevelUpTabId>>(new Set());
  readonly completedSteps = this.completedStepsSignal.asReadonly();

  readonly newExperienceDescription = signal('');
  readonly selectedAdvancements = signal<AdvancementChoice[]>([]);
  readonly selectedDomainCards = signal<CardData[]>([]);
  readonly equippedNewCardIds = signal<number[]>([]);
  readonly unequipDomainCardId = signal<number | undefined>(undefined);
  readonly trades = signal<DomainCardTradeRequest[]>([]);
  readonly tradeDisplayPairs = signal<TradeDisplayPair[]>([]);
  readonly tradeRow = signal<TradeRow | null>(null);
  readonly tradesSkipped = signal(false);
  readonly tradeDropped = signal(false);

  readonly martialStanceCards = signal<CardData[]>([]);
  readonly martialStanceCardsLoading = signal(false);
  readonly martialStanceCardsError = signal(false);
  readonly selectedMartialStanceIds = signal<number[]>([]);

  readonly companionSelection = signal<CompanionStepSelection | null>(null);
  private readonly companionTrainingSelections = signal<Record<number, CompanionTrainingSelection[]>>({});
  readonly companionExperienceGrants = signal<CompanionExperienceGrant[]>([]);

  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  /**
   * True once the level-up call has succeeded. Guards the two-phase submit: if the follow-up
   * stance PUT fails, resubmitting must NOT level the character a second time.
   */
  private readonly levelUpCompleted = signal(false);
  /**
   * What the server already holds of a brand-new companion, which has to be saved BEFORE the
   * level-up call because its id is sent inside that request as `newCompanionId`. A retry compares
   * the draft with this and sends only the differences. Restoring needs no such record: the
   * backend restores the companion as part of the level-up request itself.
   */
  private readonly savedCompanion = signal<SavedCompanion | null>(null);
  /**
   * Holds the player on Review while a submit is running, and after the level-up itself is saved:
   * from then on only the stance save can be retried, so changing another step would look like it
   * worked without reaching the server.
   */
  readonly stepsLocked = computed(() => this.submitting() || this.levelUpCompleted());
  readonly showLevelDownDialog = signal(false);
  readonly levelDownProcessing = signal(false);

  private characterId = 0;

  readonly isMaxLevel = computed(() => {
    const sheet = this.characterSheet();
    return sheet !== null && sheet.level >= 10;
  });

  readonly isMinLevel = computed(() => {
    const options = this.levelUpOptions();
    return options !== null && options.currentLevel <= 1;
  });

  readonly isTierTransition = computed(() => {
    const options = this.levelUpOptions();
    return !!options && (options.tierTransition || options.currentTier !== options.nextTier);
  });

  readonly ownedDomainCardIds = computed(() => {
    const raw = this.rawSheet();
    return raw ? raw.domainCardIds : [];
  });

  /** Every domain card the character owns, loadout and vault. */
  readonly ownedDomainCards = computed(() => this.characterSheet()?.domainCards ?? []);

  readonly equippedDomainCards = computed(() => this.characterSheet()?.equippedDomainCards ?? []);

  /**
   * Recomputed from `showMartialStanceStep` (not fixed at load time) so the `martial-stance` tab
   * appears as soon as the player chooses a MULTICLASS/UPGRADE_SUBCLASS advancement that newly
   * grants Stance Fighter -- the advancements step comes before the martial-stance tab in
   * `ALL_LEVEL_UP_TABS`, so the tab must react to that choice, not just the character's
   * already-owned subclass cards. Same reactive treatment for `needsCompanionStep` and the
   * generated `training` tabs (one per `eligibleCompanionTrainings` entry).
   */
  readonly visibleTabs = computed<LevelUpTab[]>(() => {
    const options = this.levelUpOptions();
    if (!options) return [];
    return computeVisibleTabs(options, {
      hasMartialStances: this.showMartialStanceStep(),
      needsCompanionStep: this.needsCompanionStep(),
      trainingCompanions: this.eligibleCompanionTrainings().map(t => ({ companionId: t.companionId, name: t.name })),
    });
  });

  /** What `level-up.html`'s `@switch` actually dispatches on -- see `models/level-up.model.ts`. */
  readonly activeTabKind = computed<LevelUpTabKind | undefined>(() =>
    this.visibleTabs().find(t => t.id === this.activeTab())?.kind
  );

  readonly activeTabCompanionId = computed<number | undefined>(() =>
    this.visibleTabs().find(t => t.id === this.activeTab())?.companionId
  );

  readonly activeTrainingEntry = computed<CompanionTrainingEligibility | undefined>(() =>
    this.eligibleCompanionTrainings().find(t => t.companionId === this.activeTabCompanionId())
  );

  /** The character before and after the choices made so far. Beta only: classic loads too little for it. */
  readonly preview = computed<LevelUpPreview | null>(() => {
    const sheet = this.rawSheet();
    const options = this.levelUpOptions();
    if (!sheet || !options || !this.isBeta()) return null;
    return previewLevelUp(sheet, {
      options,
      advancements: this.selectedAdvancements(),
      newExperienceDescription: this.newExperienceDescription(),
      subclassCardLookup: id => this.subclassService.getCachedCardResponseById(id),
      companionHopeSlots: hopeSlotsFromCompanions(Object.values(this.companionTrainingSelections()).flat(), this.restoredCompanion()),
    });
  });

  readonly headerStats = levelUpHeaderStats;
  readonly lineageOf = lineageOf;

  private readonly restoredCompanion = computed(() => {
    const selection = this.companionSelection();
    return selection?.mode === 'restore'
      ? this.restorableCompanions().find(companion => companion.id === selection.companionId)
      : undefined;
  });

  readonly bonusDomainCardSlots = computed<number>(() =>
    countBonusSlotsFromAdvancements(
      this.selectedAdvancements(),
      new Set(this.rawSheet()?.subclassCardIds ?? []),
      (id) => this.subclassService.getCachedCardResponseById(id),
    )
  );

  /** Domains and level caps for this level-up, including a domain gained by multiclassing in it. */
  readonly domainAccess = computed<DomainAccess[]>(() => {
    const options = this.levelUpOptions();
    return options ? effectiveDomainAccess(options, this.selectedAdvancements()) : [];
  });

  /** The level cap of each extra card picked in this level-up, highest first. */
  private readonly extraCardCaps = computed<number[]>(() =>
    (this.levelUpOptions()?.gainDomainCardLevelCaps ?? [])
      .slice(0, countOfType(this.selectedAdvancements(), 'GAIN_DOMAIN_CARD'))
  );

  readonly domainCardMaxSelections = computed<number>(() =>
    1 + this.extraCardCaps().length + this.bonusDomainCardSlots()
  );

  readonly domainCardCapNotice = computed<string | null>(() =>
    extraCardCapNotice(this.extraCardCaps(), this.levelUpOptions()?.nextLevel ?? 0)
  );

  private readonly allDomainCardsPicked = computed(() =>
    this.selectedDomainCards().length === this.domainCardMaxSelections()
  );

  private readonly domainCardAssignment = computed(() =>
    this.allDomainCardsPicked() ? assignDomainCards(this.selectedDomainCards(), this.extraCardCaps()) : null
  );

  readonly domainCardPicksBreakCap = computed(() =>
    this.allDomainCardsPicked() && this.domainCardAssignment() === null
  );

  private readonly newCardsLoadoutFit = computed(() => {
    const options = this.levelUpOptions();
    return loadoutFit(
      this.equippedNewCardIds().length,
      options?.equippedDomainCardCount ?? 0,
      options?.maxEquippedDomainCards ?? 0,
    );
  });

  private readonly equipPlanFits = computed(() => {
    const fit = this.newCardsLoadoutFit();
    return fit === 'fits' || (fit === 'needs-unequip' && this.unequipDomainCardId() !== undefined);
  });

  /** Cards in the loadout once this level-up's new cards are placed, before any trade. */
  readonly loadoutCardIds = computed<number[]>(() => [
    ...this.equippedDomainCards().map(c => c.id).filter(id => id !== this.unequipDomainCardId()),
    ...this.equippedNewCardIds(),
  ]);

  private readonly tradeHalfDone = computed(() => {
    const row = this.tradeRow();
    return row !== null && row.tradedOut.length !== row.tradedIn.length;
  });

  readonly tradeUnfinished = computed(() =>
    (this.tradeDropped() || this.tradeHalfDone()) && !this.completedSteps().has('domain-trades')
  );

  readonly unfinishedStepIds = computed(() =>
    new Set(unfinishedSteps(this.visibleTabs(), this.completedSteps(), this.tradeUnfinished()).map(t => t.id))
  );

  readonly position = computed(() =>
    flowPosition(this.visibleTabs(), this.activeTab(), this.unfinishedStepIds())
  );

  /** Classic names the unfinished step. The beta footer lets the step say it in its own words. */
  readonly blockedText = computed(() => blockedReason(this.position()));
  readonly footerText = computed(() => blockedReason(this.position(), this.missingText()));
  readonly submitLabel = computed(() => submitLabel(this.submitting(), this.levelUpCompleted()));

  readonly tradeReviewPairs = computed<TradeReviewPair[]>(() =>
    this.tradeDisplayPairs().map(pair => ({
      ...pair,
      receivedEquipped: this.trades().some(t => t.equipTradedInCardIds.length > 0),
    }))
  );

  /**
   * True when a chosen advancement THIS level-up newly grants a subclass card carrying the
   * "Stance Fighter" feature -- e.g. multiclassing into Martial Artist. Distinct from already
   * having the feature: the acquisition grant ("choose two martial stances from Tier 1") only
   * fires the level-up the feature is newly taken, never again afterward.
   */
  readonly acquiresMartialStancesThisLevelUp = computed<boolean>(() =>
    acquiresMartialStances(
      this.selectedAdvancements(),
      new Set(this.rawSheet()?.subclassCardIds ?? []),
      (id) => this.subclassService.getCachedCardResponseById(id),
      hasMartialStances(this.rawSheet()?.subclassCards),
    )
  );

  /**
   * True for characters with the Martial Artist's "Stance Fighter" feature -- the rules grant an
   * additional known stance on every level-up (not just tier transitions), so this gates the
   * `martial-stance` step independently of `computeVisibleTabs`'s tier-achievement logic. Also
   * true on the level-up that newly ACQUIRES the feature (see `acquiresMartialStances` above),
   * since a multiclassed character's existing `subclassCards` won't include the subclass being
   * chosen during this same level-up.
   */
  readonly showMartialStanceStep = computed(() =>
    hasMartialStances(this.rawSheet()?.subclassCards) || this.acquiresMartialStancesThisLevelUp()
  );

  readonly knownMartialStanceIds = computed(() => this.rawSheet()?.knownMartialStanceIds ?? []);

  /**
   * Number of stances this step must collect: 2 on the acquiring level-up (the foundation card's
   * full "choose two martial stances from Tier 1" grant, same as at character creation), 1 on
   * every other level-up ("choose an additional stance"). The acquisition grant and the ongoing
   * per-level grant never stack on the same level-up.
   */
  readonly requiredMartialStanceCount = computed<number>(() => this.acquiresMartialStancesThisLevelUp() ? 2 : 1);

  /**
   * Highest selectable stance tier. Pinned to Tier 1 on the acquiring level-up, per "choose two
   * martial stances from Tier 1" -- otherwise stances of the character's tier or lower are
   * selectable, per "choose an additional stance from your tier or lower", with tier derived from
   * the level being leveled up TO.
   */
  readonly martialStanceMaxTier = computed(() =>
    this.acquiresMartialStancesThisLevelUp() ? 1 : tierForLevel(this.levelUpOptions()?.nextLevel ?? 1)
  );

  /** True when a chosen advancement THIS level-up newly grants the Beastbound Ranger's Companion
   * foundation feature -- the `acquiresMartialStancesThisLevelUp` analog, gated on
   * `hasCompanionFeature` instead of `hasMartialStances`. */
  readonly acquiresCompanionFeatureThisLevelUp = computed<boolean>(() =>
    acquiresCompanionFeature(
      this.selectedAdvancements(),
      new Set(this.rawSheet()?.subclassCardIds ?? []),
      (id) => this.subclassService.getCachedCardResponseById(id),
      hasCompanionFeature(this.rawSheet()?.subclassCards),
    )
  );

  /**
   * Gates the `companion` tab: shown only the level-up that newly grants the feature (not every
   * level-up thereafter -- a character who already has the feature and no companion can still add
   * one from the character sheet's own "+ Add Companion", out of scope here), AND only while the
   * character has no active companion yet (companions plan §3.4/§6.6).
   */
  readonly needsCompanionStep = computed<boolean>(() =>
    this.acquiresCompanionFeatureThisLevelUp() && this.activeCompanions().length === 0
  );

  /** Extra Training picks granted THIS level-up by Expert/Advanced Training -- see
   * `companionTrainingBonusPicks` for why this must be recomputed client-side. */
  readonly companionTrainingBonusPicksThisLevelUp = computed<number>(() =>
    companionTrainingBonusPicks(
      this.selectedAdvancements(),
      new Set(this.rawSheet()?.subclassCardIds ?? []),
      (id) => this.subclassService.getCachedCardResponseById(id),
    )
  );

  readonly eligibleCompanionTrainings = computed<CompanionTrainingEligibility[]>(() =>
    this.levelUpOptions()?.companionTraining ?? []
  );

  readonly restorableCompanions = computed<CompanionApiResponse[]>(() =>
    this.levelUpOptions()?.restorableCompanions ?? []
  );

  /** Every eligible companion also gains a new Experience on a tier transition -- companions plan
   * §3.2. Empty on a non-tier-transition level-up, same gate as the character's own grant. */
  readonly companionExperienceTargets = computed<CompanionExperienceTarget[]>(() =>
    this.isTierTransition() ? this.eligibleCompanionTrainings().map(t => ({ companionId: t.companionId, name: t.name })) : []
  );

  readonly companionReviewEntries = computed<CompanionReviewEntry[]>(() => {
    const entries: CompanionReviewEntry[] = [];
    const selection = this.companionSelection();
    if (selection) {
      entries.push({
        companionId: selection.mode === 'restore' ? selection.companionId : -1,
        name: selection.mode === 'create' ? selection.draft.payload.name : selection.name,
        statusLabel: selection.mode === 'create' ? 'Creating new' : 'Restoring',
        trainingLabels: [],
        created: selection.mode === 'create' ? selection.draft : undefined,
      });
    }
    for (const training of this.eligibleCompanionTrainings()) {
      const experience = this.companionExperienceGrants().find(g => g.companionId === training.companionId);
      entries.push({
        companionId: training.companionId,
        name: training.name,
        trainingLabels: this.trainingSelectionsFor(training.companionId).map(s => this.formatTrainingLabel(s, training)),
        experienceDescription: experience?.description.trim() ? experience.description : undefined,
      });
    }
    return entries;
  });

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (isNaN(id) || id <= 0) {
      this.error.set('Invalid character ID.');
      this.loading.set(false);
      return;
    }
    this.characterId = id;
    this.loadData(id);
  }

  onTabSelected(tabId: LevelUpTabId): void {
    if (this.stepsLocked()) return;
    this.submitError.set(null);
    this.activeTab.set(tabId);
    if (tabId === 'domain-trades' && !this.tradeHalfDone()) {
      this.markStepComplete('domain-trades');
    }
    if (tabId === 'martial-stance') {
      this.loadMartialStanceCards();
    }
  }

  onMartialStanceSelected(stanceIds: number[]): void {
    this.selectedMartialStanceIds.set(stanceIds);
    if (stanceIds.length === this.requiredMartialStanceCount()) {
      this.markStepComplete('martial-stance');
    } else {
      this.removeStepComplete('martial-stance');
    }
  }

  onExperienceDescriptionChanged(description: string): void {
    this.newExperienceDescription.set(description);
    this.refreshTierAchievementsCompletion();
  }

  onCompanionExperiencesChanged(grants: CompanionExperienceGrant[]): void {
    this.companionExperienceGrants.set(grants);
    this.refreshTierAchievementsCompletion();
  }

  private refreshTierAchievementsCompletion(): void {
    const ownComplete = this.newExperienceDescription().trim().length > 0;
    const companionsComplete = this.companionExperienceTargets().every(target =>
      (this.companionExperienceGrants().find(g => g.companionId === target.companionId)?.description ?? '').trim().length > 0
    );
    if (ownComplete && companionsComplete) {
      this.markStepComplete('tier-achievements');
    } else {
      this.removeStepComplete('tier-achievements');
    }
  }

  onAdvancementsChanged(advancements: AdvancementChoice[]): void {
    this.selectedAdvancements.set(advancements);
    if (areAdvancementsComplete(advancements, this.levelUpOptions()?.availableAdvancements ?? [])) {
      this.markStepComplete('advancements');
    } else {
      this.removeStepComplete('advancements');
    }
    // Changing advancements can change whether the martial-stance/companion steps are shown at
    // all, how many stances martial-stance requires, and how many picks each training tab has
    // (Expert/Advanced Training's reactive bonus). Selections made under the old rules would
    // otherwise survive as a stale "complete" flag, letting the user submit an under-filled or
    // now-invalid selection.
    this.clearMartialStanceSelections();
    this.clearCompanionSelections();
    this.revalidateDomainCards();
  }

  /**
   * Keeps the domain cards picked so far only while they still fit the advancements: the domains
   * on offer, the level caps and the number of picks can all have changed.
   */
  private revalidateDomainCards(): void {
    const legal = this.selectedDomainCards().filter(c => isCardWithinAccess(c, this.domainAccess()));
    const kept = legal.length > this.domainCardMaxSelections() ? [] : legal;
    this.selectedDomainCards.set(kept);
    this.equippedNewCardIds.update(ids => ids.filter(id => kept.some(c => c.id === id)));
    if (this.newCardsLoadoutFit() !== 'needs-unequip') this.unequipDomainCardId.set(undefined);
    this.refreshDomainCardStep();
  }

  private refreshDomainCardStep(): void {
    this.revalidateTrade();
    if (this.domainCardAssignment() && this.equipPlanFits()) {
      this.markStepComplete('domain-card');
    } else {
      this.removeStepComplete('domain-card');
    }
  }

  /** Drops a trade whose incoming card is no longer allowed or is now being gained another way. */
  private revalidateTrade(): void {
    const tradedIn = this.tradeRow()?.tradedIn ?? [];
    const stillLegal = tradedIn.every(card =>
      isCardWithinAccess(card, this.domainAccess()) && !this.selectedDomainCards().some(c => c.id === card.id)
    );
    if (stillLegal) {
      this.revalidateTradeEquip();
      return;
    }
    this.trades.set([]);
    this.tradeDisplayPairs.set([]);
    this.tradeRow.set(null);
    this.tradeDropped.set(true);
    this.removeStepComplete('domain-trades');
  }

  /** Sends the traded-in card to the vault when the new cards have taken its loadout slot. */
  private revalidateTradeEquip(): void {
    // The loadout is briefly over its limit until the player picks a card to unequip.
    if (!this.equipPlanFits()) return;
    const row = this.tradeRow();
    const max = this.levelUpOptions()?.maxEquippedDomainCards ?? 0;
    if (!row?.equipTradedIn.length || canEquipTradeIn(this.loadoutCardIds(), row.tradedOut[0]?.id, max)) return;
    this.tradeRow.set({ ...row, equipTradedIn: [] });
    this.trades.update(trades => trades.map(t => ({ ...t, equipTradedInCardIds: [] })));
  }

  /** Drops any stance picks and the step's completed flag, so the step must be re-satisfied. */
  private clearMartialStanceSelections(): void {
    this.selectedMartialStanceIds.set([]);
    this.removeStepComplete('martial-stance');
  }

  /** Drops the companion tab's create/restore choice and every training tab's staged picks, so
   * each must be re-satisfied under the (possibly changed) eligibility/picks-available rules. */
  private clearCompanionSelections(): void {
    this.companionSelection.set(null);
    this.removeStepComplete('companion');
    this.companionTrainingSelections.set({});
    for (const training of this.eligibleCompanionTrainings()) {
      this.removeStepComplete(`training-${training.companionId}`);
    }
  }

  onCompanionSelectionChanged(selection: CompanionStepSelection | null): void {
    this.companionSelection.set(selection);
    if (selection) {
      this.markStepComplete('companion');
    } else {
      this.removeStepComplete('companion');
    }
  }

  trainingSelectionsFor(companionId: number): CompanionTrainingSelection[] {
    return this.companionTrainingSelections()[companionId] ?? [];
  }

  picksAvailableFor(companionId: number): number {
    const entry = this.eligibleCompanionTrainings().find(t => t.companionId === companionId);
    return (entry?.picksAvailable ?? 0) + this.companionTrainingBonusPicksThisLevelUp();
  }

  onTrainingSelectionsChanged(companionId: number, selections: CompanionTrainingSelection[]): void {
    this.companionTrainingSelections.update(current => ({ ...current, [companionId]: selections }));
    const tabId = `training-${companionId}`;
    if (selections.length === this.picksAvailableFor(companionId)) {
      this.markStepComplete(tabId);
    } else {
      this.removeStepComplete(tabId);
    }
  }

  private formatTrainingLabel(selection: CompanionTrainingSelection, companion: CompanionTrainingEligibility): string {
    const label = COMPANION_TRAINING_LABELS[selection.option];
    // Beta only: the classic Review keeps its wording.
    const raised = this.isBeta() && companion.currentStats.experiences?.find(e => e.id === selection.targetExperienceId);
    if (raised) return `${label} (${raised.description})`;
    if (selection.viciousAxis) {
      return `${label} (${selection.viciousAxis === 'DAMAGE_DIE' ? 'Damage Die' : 'Range'})`;
    }
    return label;
  }

  onDomainCardsSelected(cards: CardData[]): void {
    this.selectedDomainCards.set(cards);
    this.equippedNewCardIds.update(ids => ids.filter(id => cards.some(c => c.id === id)));
    this.refreshDomainCardStep();
  }

  onEquippedIdsChanged(cardIds: number[]): void {
    this.equippedNewCardIds.set(cardIds);
    this.refreshDomainCardStep();
  }

  onUnequipCardIdChanged(cardId: number | undefined): void {
    this.unequipDomainCardId.set(cardId);
    this.refreshDomainCardStep();
  }

  onTradesChanged(trades: DomainCardTradeRequest[]): void {
    this.trades.set(trades);
    if (this.tradeHalfDone()) {
      this.removeStepComplete('domain-trades');
    } else {
      this.markStepComplete('domain-trades');
    }
  }

  onTradeDisplayChanged(pairs: TradeDisplayPair[]): void {
    this.tradeDisplayPairs.set(pairs);
  }

  onTradeRowChanged(row: TradeRow | null): void {
    this.tradeRow.set(row);
    this.tradeDropped.set(false);
  }

  onTradesSkippedChanged(skipped: boolean): void {
    this.tradesSkipped.set(skipped);
  }

  onSubmit(): void {
    if (this.submitting()) return;
    const unfinished = unfinishedSteps(this.visibleTabs(), this.completedSteps(), this.tradeUnfinished());
    const assignment = this.domainCardAssignment();
    if (unfinished.length > 0 || !assignment) {
      this.submitError.set(`Finish these steps before leveling up: ${unfinished.map(t => t.label).join(', ')}.`);
      return;
    }

    const extras = [...assignment.extras];
    const advancements = this.selectedAdvancements().map(a => {
      const extra = a.type === 'GAIN_DOMAIN_CARD' ? extras.shift() : undefined;
      return extra
        ? { ...a, domainCardId: extra.id, equipDomainCard: this.equippedNewCardIds().includes(extra.id) }
        : a;
    });

    this.submitting.set(true);
    this.submitError.set(null);

    // Phase 0: resolve `newCompanionId` before the level-up call itself, since a brand-new
    // companion's id must be sent INSIDE that request. See `savedCompanion` for how a retry
    // avoids creating a second companion.
    let companionReady = false;
    this.resolveCompanionId().pipe(
      switchMap(newCompanionId => {
        companionReady = true;
        const request = assembleLevelUpRequest({
          advancements,
          newExperienceDescription: this.isTierTransition() ? this.newExperienceDescription() : undefined,
          newDomainCardId: assignment.endOfLevel.id,
          equippedNewCardIds: this.equippedNewCardIds(),
          unequipDomainCardId: this.unequipDomainCardId(),
          trades: this.trades(),
          bonusDomainCardIds: assignment.bonus.map(c => c.id),
          companionTrainings: Object.values(this.companionTrainingSelections()).flat(),
          companionExperiences: this.isTierTransition()
            ? this.companionExperienceGrants().filter(g => g.description.trim().length > 0)
            : [],
          newCompanionId,
        });

        // The level-up and the stance attach are two calls. If the level-up lands but the stance
        // PUT fails, the character is ALREADY leveled -- resubmitting `levelUp` would level them a
        // second time. So record that the first phase succeeded and, on retry, resume from the
        // stance PUT.
        const firstPhase$: Observable<unknown> = this.levelUpCompleted()
          ? of(null)
          : this.characterSheetService
              .levelUp(this.characterId, request)
              .pipe(tap(() => this.levelUpCompleted.set(true)));

        return firstPhase$.pipe(switchMap(() => this.attachMartialStance()));
      }),
    ).subscribe({
      next: () => {
        this.submitting.set(false);
        this.router.navigate(['/character', this.characterId]);
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        const message = err && typeof err === 'object' && 'error' in err
          ? (err.error as { message?: string } | undefined)?.message
          : undefined;

        if (!companionReady) {
          this.submitError.set(message ?? 'Failed to save your companion. Submit again to retry.');
          return;
        }

        this.submitError.set(
          this.levelUpCompleted()
            ? 'Your character leveled up, but the new stance could not be saved. Submit again to retry saving the stance.'
            : (message ?? 'Failed to level up. Please try again.'),
        );
      },
    });
  }

  /**
   * Resolves the id to send as `LevelUpRequest.newCompanionId`, first bringing a new companion on
   * the server in line with the current draft. A restored companion needs no call of its own.
   */
  private resolveCompanionId(): Observable<number | undefined> {
    const selection = this.companionSelection();
    if (!selection) return of(undefined);
    if (selection.mode === 'restore') return of(selection.companionId);

    const { payload, experiences } = selection.draft;
    return this.saveCompanion(payload).pipe(
      switchMap(id => this.saveCompanionExperiences(id, experiences.filter(isExperienceComplete)).pipe(map(() => id))),
    );
  }

  private saveCompanion(payload: CreateCompanionRequest): Observable<number> {
    const saved = this.savedCompanion();
    if (!saved) {
      return this.companionService.createCompanion(payload).pipe(
        tap(created => this.savedCompanion.set({ id: created.id, payload, experiences: [] })),
        map(created => created.id),
      );
    }
    if (saved.payload === payload) return of(saved.id);

    // An update leaves omitted fields as they were, so fields cleared in the new draft are spelled out.
    const update: UpdateCompanionRequest = {
      name: payload.name,
      description: payload.description ?? '',
      evasion: payload.evasion ?? (COMPANION_FORM_DEFAULTS['evasion'] as number),
      attackName: payload.attackName,
      attackRange: payload.attackRange,
      damageDice: payload.damageDice,
      damageType: payload.damageType,
      stressMax: payload.stressMax ?? (COMPANION_FORM_DEFAULTS['stressMax'] as number),
    };
    return this.companionService.updateCompanion(saved.id, update).pipe(
      tap(() => this.savedCompanion.update(current => current && { ...current, payload })),
      map(() => saved.id),
    );
  }

  /**
   * Removes saved Experiences the draft no longer has and adds the missing ones. The calls run one
   * at a time and each is recorded as it succeeds: running them together would cancel the others
   * on the first failure, losing track of what the server had already saved.
   */
  private saveCompanionExperiences(companionId: number, wanted: Experience[]): Observable<unknown> {
    const missing = [...wanted];
    const removed = (this.savedCompanion()?.experiences ?? []).filter(saved => {
      const match = missing.findIndex(e => e.name === saved.name && e.modifier === saved.modifier);
      if (match >= 0) missing.splice(match, 1);
      return match < 0;
    });

    return concat(
      ...removed.map(experience => this.characterSheetService.deleteExperience(experience.id).pipe(
        // Already gone, e.g. deleted by an earlier attempt whose reply was lost.
        catchError((err: unknown) =>
          err instanceof HttpErrorResponse && err.status === 404 ? of(undefined) : throwError(() => err)
        ),
        tap(() => this.updateSavedExperiences(list => list.filter(e => e.id !== experience.id))),
      )),
      ...missing.map(experience => this.characterSheetService.createExperience({
        companionId,
        description: experience.name,
        modifier: experience.modifier!,
      }).pipe(
        tap(created => this.updateSavedExperiences(list => [...list, { ...experience, id: created.id }])),
      )),
    ).pipe(toArray<unknown>());
  }

  private updateSavedExperiences(change: (saved: SavedExperience[]) => SavedExperience[]): void {
    this.savedCompanion.update(current => current && { ...current, experiences: change(current.experiences) });
  }

  /**
   * Adds the newly chosen stance(s) to the character's known stances. `knownMartialStanceIds` is
   * a full-collection replacement on the backend, so this sends the existing ids plus ALL newly
   * selected ones -- sending only the new id(s) would silently wipe every previously known
   * stance.
   */
  private attachMartialStance() {
    const newStanceIds = this.selectedMartialStanceIds();
    // Defense in depth: the step's own cap and the completed-step gate should both already
    // guarantee this, but the required count is derived from the chosen advancements and can move
    // after the step was satisfied. Re-check against the CURRENT requirement rather than trusting
    // a flag set earlier, so an under-filled selection can never be persisted.
    if (!this.showMartialStanceStep() || newStanceIds.length !== this.requiredMartialStanceCount()) {
      return of(null);
    }
    const next = [...this.knownMartialStanceIds(), ...newStanceIds];
    return this.characterSheetService.updateCharacterSheet(this.characterId, { knownMartialStanceIds: next });
  }

  onLevelDownClick(): void {
    this.showLevelDownDialog.set(true);
  }

  onLevelDownConfirm(): void {
    this.levelDownProcessing.set(true);
    this.characterSheetService.undoLevelUp(this.characterId).subscribe({
      next: () => {
        this.levelDownProcessing.set(false);
        this.showLevelDownDialog.set(false);
        this.router.navigate(['/character', this.characterId]);
      },
      error: () => {
        this.levelDownProcessing.set(false);
      },
    });
  }

  onLevelDownCancel(): void {
    this.showLevelDownDialog.set(false);
  }

  private loadData(id: number): void {
    const expandFields = [
      'experiences', 'subclassCards', 'domainCards',
      'features', 'costTags',
      // Everything that modifies a stat, for the preview. Classic does not show it.
      ...(this.isBeta() ? ['ancestryCards', 'communityCards', 'inventoryWeapons', 'inventoryArmors', 'modifiers'] : []),
    ];

    forkJoin({
      sheet: this.characterSheetService.getCharacterSheet(id, expandFields),
      options: this.characterSheetService.getLevelUpOptions(id),
      companions: this.companionService.getCompanions(id),
    }).subscribe({
      next: ({ sheet, options, companions }) => {
        const user = this.authService.user();
        if (user && sheet.ownerId !== user.id) {
          this.error.set('You do not own this character.');
          this.loading.set(false);
          return;
        }

        this.rawSheet.set(sheet);
        this.characterSheet.set(mapToCharacterSheetView(sheet));
        this.levelUpOptions.set(options);
        this.activeCompanions.set(companions);

        this.activeTab.set(this.visibleTabs()[0].id);

        this.loading.set(false);
      },
      error: () => {
        this.error.set('Failed to load level-up data.');
        this.loading.set(false);
      },
    });
  }

  private loadMartialStanceCards(): void {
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

  private markStepComplete(tabId: LevelUpTabId): void {
    const updated = new Set(this.completedStepsSignal());
    updated.add(tabId);
    this.completedStepsSignal.set(updated);
  }

  private removeStepComplete(tabId: LevelUpTabId): void {
    const updated = new Set(this.completedStepsSignal());
    updated.delete(tabId);
    this.completedStepsSignal.set(updated);
  }
}
