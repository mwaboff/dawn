import { CharacterSheetResponse } from '../../create-character/models/character-sheet-api.model';
import { CompanionApiResponse, CompanionTrainingOption, ViciousAxis } from '../../../shared/models/companion-api.model';

export type AdvancementType =
  | 'BOOST_TRAITS' | 'GAIN_HP' | 'GAIN_STRESS' | 'BOOST_EXPERIENCES'
  | 'GAIN_DOMAIN_CARD' | 'BOOST_EVASION' | 'UPGRADE_SUBCLASS'
  | 'BOOST_PROFICIENCY' | 'MULTICLASS'
  | 'FEATURE_DOMAIN_CARD' | 'UPGRADE_COMBO_DIE';

export type TraitEnum = 'AGILITY' | 'STRENGTH' | 'FINESSE' | 'INSTINCT' | 'PRESENCE' | 'KNOWLEDGE';

export interface AvailableAdvancement {
  type: AdvancementType;
  description: string;
  /** How many of the level-up's two advancement slots one pick uses. */
  cost: 1 | 2;
  /** Slots each tier adds for this option. */
  limitPerTier: number;
  usedInTier: number;
  /** Picks still open across every tier unlocked so far, so it can exceed `limitPerTier`. */
  remaining: number;
  mutuallyExclusiveWith: AdvancementType[];
  /** Why the option can't be picked; set when `remaining` is 0. */
  unavailableReason: string | null;
}

export interface DomainAccess {
  domainId: number;
  /** Highest card level this character can take from the domain at the new level. */
  maxLevel: number;
}

export interface CompanionTrainingAvailableOption {
  option: CompanionTrainingOption;
  remaining: number;
}

/**
 * One eligible companion's Training availability for this level-up (core WP5). Eligibility is
 * active (not soft-deleted) + `advancesOnLevelUp` + existed before this level-up -- a companion
 * created by THIS level-up never appears here (see `level-up.ts`'s phase-0 companion creation).
 * `picksAvailable` is always the baseline (1) here, since this endpoint runs before advancements
 * are chosen -- see `companionTrainingBonusPicks` for the reactive client-side recompute.
 */
export interface CompanionTrainingEligibility {
  companionId: number;
  name: string;
  currentStats: CompanionApiResponse;
  availableOptions: CompanionTrainingAvailableOption[];
  picksAvailable: number;
}

export interface LevelUpOptionsResponse {
  currentLevel: number;
  nextLevel: number;
  currentTier: number;
  nextTier: number;
  tierTransition: boolean;
  availableAdvancements: AvailableAdvancement[];
  domainCardLevelCap: number;
  /** First entry of `gainDomainCardLevelCaps`; null when no extra card is open. */
  gainDomainCardLevelCap: number | null;
  /** Highest card level for each extra card still open from `GAIN_DOMAIN_CARD`, highest first, on
   * top of `domainAccess`. A second extra card in one level can have a lower cap than the first. */
  gainDomainCardLevelCaps: number[];
  accessibleDomainIds: number[];
  domainAccess: DomainAccess[];
  equippedDomainCardCount: number;
  maxEquippedDomainCards: number;
  /** Optional for responses that predate core WP5; treat a missing value as `[]`. */
  companionTraining?: CompanionTrainingEligibility[];
  /** Soft-deleted companions (`origin: 'SUBCLASS_FEATURE'`) eligible to restore this level-up,
   * already scoped to this sheet. Optional for the same reason; treat a missing value as `[]`. */
  restorableCompanions?: CompanionApiResponse[];
}

export interface AdvancementChoice {
  type: AdvancementType;
  traits?: TraitEnum[];
  experienceIds?: number[];
  boostNewExperience?: boolean;
  domainCardId?: number;
  equipDomainCard?: boolean;
  subclassCardId?: number;
  /** Required for `MULTICLASS`: the one domain taken from the new class. */
  multiclassDomainId?: number;
}

export interface DomainCardTradeRequest {
  tradeOutCardIds: number[];
  tradeInCardIds: number[];
  equipTradedInCardIds: number[];
}

export interface CompanionTrainingSelection {
  companionId: number;
  option: CompanionTrainingOption;
  /** Required iff `option === 'VICIOUS'`. */
  viciousAxis?: ViciousAxis;
  /** Required iff `option === 'INTELLIGENT'`; must belong to this companion. */
  targetExperienceId?: number;
}

export interface CompanionExperienceGrant {
  companionId: number;
  description: string;
}

export interface LevelUpRequest {
  advancements: AdvancementChoice[];
  newExperienceDescription?: string;
  newDomainCardId: number;
  equipNewDomainCard?: boolean;
  unequipDomainCardId?: number;
  trades?: DomainCardTradeRequest[];
  companionTrainings?: CompanionTrainingSelection[];
  /** Tier-transition-only; ignored by the backend otherwise, but `level-up.ts` never sends it on
   * a non-tier-transition level-up regardless (mirrors `newExperienceDescription`'s own gate). */
  companionExperiences?: CompanionExperienceGrant[];
  /** The companion this level-up newly associates -- either a brand-new companion (created via a
   * phase-0 `CompanionService.createCompanion` call before this request, since its id must exist
   * to be sent here) or an existing soft-deleted companion the player chose to restore instead
   * (no separate call: the backend restores it as part of applying this same request). */
  newCompanionId?: number;
}

export interface TradeDisplayPair {
  gaveUpName: string;
  receivedName: string;
}

export interface TradeReviewPair extends TradeDisplayPair {
  receivedEquipped: boolean;
}

export interface LevelUpResponse {
  characterSheet: CharacterSheetResponse;
  advancementLogId: number;
  appliedChanges: string[];
}
