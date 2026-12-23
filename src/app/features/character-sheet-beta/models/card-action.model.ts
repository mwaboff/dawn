import {
  FeatureActionResponse,
  FeatureActionState,
  FeatureActionStepResponse,
} from '../../../shared/models/feature-action-api.model';
import { AdvantageState, RollModifier } from '../../../shared/models/dice-roller.model';
import { WeaponTrait } from '../../../shared/models/weapon-api.model';
import { ExperienceDisplay } from '../../character-sheet/models/character-sheet-view.model';
import { SourcedModifier } from '../../character-sheet/utils/modifier-calculator.utils';
import { UpdateCharacterSheetRequest } from '../../create-character/models/character-sheet-api.model';

/** One feature's actions and what the character has saved for them. */
export interface ActionSource {
  /** The card the saved state belongs to. */
  readonly cardId: number;
  /** Names the rolls and the lines of a rest summary. */
  readonly name: string;
  /** The card's own words for the feature. */
  readonly description: string;
  readonly actions: readonly FeatureActionResponse[];
  readonly states: readonly FeatureActionState[];
  /** Tokens on the card. */
  readonly tokens: number;
  /** The number the player last entered for this feature, offered again where the text refers to it. */
  readonly lastAmount?: number;
}

/**
 * What the action rules read from the sheet. Marked slots and Hope keep the API's names, so
 * `hopeMarked` is how much Hope the character has.
 */
export interface ActionSheet {
  readonly hopeMarked: number;
  readonly hopeMax: number;
  readonly stressMarked: number;
  readonly stressMax: number;
  readonly hitPointMarked: number;
  readonly hitPointMax: number;
  readonly armorMarked: number;
  readonly armorMax: number;
  readonly armorEquipped: boolean;
  readonly proficiency: number;
  readonly traits: Readonly<Record<WeaponTrait, number>>;
  /** The higher one when the character has two. Null when no subclass card names one. */
  readonly spellcastTrait: number | null;
  /** What an attack can roll with: one entry per equipped weapon. */
  readonly attackTraits: readonly AttackTrait[];
  /** The same for an attack that must use the primary weapon. */
  readonly primaryAttackTraits: readonly AttackTrait[];
  /** Bonuses from equipped cards, labelled for the dice tray. `rollRequest` already adds them. */
  readonly attackBonuses: readonly RollModifier[];
  readonly damageBonuses: readonly RollModifier[];
  /** The domain of each equipped card. */
  readonly loadoutDomains: readonly string[];
  readonly vaultDomains: readonly string[];
  readonly experiences: readonly ExperienceDisplay[];
}

/** A bonus from a domain card, named after the feature that gives it. */
export interface CardBonus extends SourcedModifier {
  /** Which Experience it raises. Only for a `BONUS_EXPERIENCE_MODIFIER`. */
  readonly experienceId?: number;
}

export interface AttackTrait {
  /** "Longsword (Strength)", or only the trait when unarmed. */
  readonly label: string;
  readonly trait: WeaponTrait;
  /** The weapon's own bonuses to attack rolls, labelled for the dice tray. */
  readonly bonuses: readonly RollModifier[];
}

/** Everything to draw for one action. */
export interface ActionGroup {
  readonly action: FeatureActionResponse;
  /** Heads the buttons when their own text isn't enough. */
  readonly label: string | null;
  readonly buttons: readonly ActionButton[];
  readonly uses: ActionUses | null;
  readonly switch: ActionSwitch | null;
  /** Shown as a tag while the action is in effect. */
  readonly advantage: AdvantageState | null;
}

/**
 * To press a button that isn't `blocked`: ask `benefits` or `question`, ask which of several
 * `attackTraits`, and confirm if it `needsHitPoint`. Then roll its `rollRequest` and save its
 * `pressUpdate`.
 */
export interface ActionButton {
  readonly action: FeatureActionResponse;
  /** Usually one. A second one takes its number from the first, so one press does both. */
  readonly steps: readonly FeatureActionStepResponse[];
  /** Someone who doesn't own the sheet is only offered `roll` and `damage`. */
  readonly kind: 'cost' | 'gain' | 'roll' | 'damage' | 'choice';
  readonly text: string;
  /** This button is an alternative to the one before it. */
  readonly orBefore: boolean;
  /** Why it can't be pressed now. */
  readonly blocked: string | null;
  /** Null unless the button makes a one-time choice. */
  readonly benefits: BenefitQuestion | null;
  readonly question: AmountQuestion | null;
  /** Empty unless this is an attack. */
  readonly attackTraits: readonly AttackTrait[];
  /** Offer the Advantage menu. Only for rolls with the Duality Dice, never for dice pools or damage. */
  readonly allowsAdvantage: boolean;
  /** Not enough free Stress, so a Hit Point would be marked if the Game Master allows it. */
  readonly needsHitPoint: boolean;
  /** `pressUpdate` needs the total of the roll. */
  readonly needsRollTotal: boolean;
  readonly marksUse: boolean;
  readonly switchesOn: boolean;
}

/** The inputs of `AmountPicker`. */
export interface AmountQuestion {
  readonly min: number;
  readonly max: number;
  readonly suggested: number;
  /** What the character has to choose from, such as "You have 4 Hope". */
  readonly available: string;
  /** What pressing the main button does, such as "Spend 3 Hope and roll 3d6". */
  readonly confirmLabel: (amount: number) => string;
}

/** What a one-time choice offers, and what is picked so far. */
export interface BenefitQuestion {
  readonly picks: number;
  readonly options: readonly BenefitOption[];
  readonly experiences: readonly ExperienceDisplay[];
  readonly chosen: ChosenBenefits;
}

export interface BenefitOption {
  /** The `choiceOption` of its steps. */
  readonly key: string;
  /** "+1 Stress slot" */
  readonly text: string;
  /** How many Experiences it raises, each a different one, and by how much. */
  readonly experienceCount: number;
  readonly experienceBonus: number;
}

export interface ChosenBenefits {
  readonly options: readonly string[];
  readonly experienceIds: readonly number[];
}

export interface ActionUses {
  readonly used: number;
  readonly max: number;
  /** "Once per long rest" */
  readonly label: string;
}

export interface ActionSwitch {
  readonly on: boolean;
  /** Why it can't be switched on now. Null while it is on, because it can always be switched off. */
  readonly blocked: string | null;
  /** Switching it on by hand spends a use, because no button does. */
  readonly marksUse: boolean;
}

/** What the player answered on the way to pressing a button. */
export interface PressChoice {
  readonly benefits?: ChosenBenefits;
  readonly amount?: number;
  readonly attackTrait?: AttackTrait;
  readonly advantage?: AdvantageState;
  /** The Game Master allows marking a Hit Point in place of Stress. */
  readonly hitPointAllowed?: boolean;
  /** The total rolled, for a button that `needsRollTotal`. */
  readonly rollTotal?: number;
}

/** A button the player pressed, with the answers given so far. */
export interface ActionPress {
  readonly source: ActionSource;
  readonly button: ActionButton;
  readonly choice: PressChoice;
}

/** What a press still has to ask: which benefits, how many, which weapon, or whether a Hit Point may be marked. */
export type PressQuestionKind = 'benefits' | 'amount' | 'attack' | 'hitPoint';

/** Absolute values for the sheet's PUT, holding only what changed. */
export type SheetUpdate = Pick<
  UpdateCharacterSheetRequest,
  | 'hopeMarked' | 'stressMarked' | 'hitPointMarked' | 'armorMarked'
  | 'featureActionStates' | 'cardTokens'
  | 'equippedDomainCardIds' | 'vaultDomainCardIds'
>;

/** What a press changed on one track of the sheet, and where that leaves it. */
export interface TrackChange {
  /** "Marked 1 Stress" */
  readonly did: string;
  /** "3 of 6 marked" */
  readonly now: string;
}

export type BreakKind = 'short' | 'long' | 'session';

/** What a rest or a new session changes. */
export interface BreakResult {
  readonly update: SheetUpdate;
  readonly summary: readonly BreakSummaryLine[];
  /** Effects that this doesn't end. */
  readonly stillActive: readonly string[];
}

export interface BreakSummaryLine {
  readonly title: string;
  /** Follows the title, so it has no capital: "effect ends, can be used again". */
  readonly detail: string;
  /** Set on a downtime move that changed nothing on this sheet. */
  readonly noChange?: boolean;
}
