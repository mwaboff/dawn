import {
  FeatureActionResponse,
  FeatureActionState,
  FeatureActionStepResponse,
} from '../../../shared/models/feature-action-api.model';
import { AdvantageState, RollRequest } from '../../../shared/models/dice-roller.model';
import { DamageType, WeaponTrait } from '../../../shared/models/weapon-api.model';
import { UpdateCharacterSheetRequest } from '../../create-character/models/character-sheet-api.model';

/** One feature's actions and what the character has saved for them. */
export interface ActionSource {
  /** The card the saved state belongs to. */
  readonly cardId: number;
  /** Names the rolls and the lines of a rest summary. */
  readonly name: string;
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
  /** Null when no subclass card names one. */
  readonly spellcastTrait: number | null;
  /** What an attack can roll with: one entry per equipped weapon. */
  readonly attackTraits: readonly AttackTrait[];
  /** The domain of each equipped card. */
  readonly loadoutDomains: readonly string[];
  readonly vaultDomains: readonly string[];
}

export interface AttackTrait {
  /** "Longsword (Strength)", or only the trait when unarmed. */
  readonly label: string;
  readonly trait: WeaponTrait;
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
  /** The character still has to make this card's one-time choice. */
  readonly choiceOpen: boolean;
}

/**
 * To press a button that isn't `blocked`: ask `question`, ask which of several `attackTraits`, and
 * confirm if it `needsHitPoint`. Then roll its `rollRequest` and save its `pressUpdate`.
 */
export interface ActionButton {
  readonly action: FeatureActionResponse;
  /** Usually one. A second one takes its number from the first, so one press does both. */
  readonly steps: readonly FeatureActionStepResponse[];
  /** Someone who doesn't own the sheet is only offered `roll` and `damage`. */
  readonly kind: 'cost' | 'gain' | 'roll' | 'damage';
  readonly text: string;
  /** This button is an alternative to the one before it. */
  readonly orBefore: boolean;
  /** Why it can't be pressed now. */
  readonly blocked: string | null;
  readonly question: AmountQuestion | null;
  /** Empty unless this is an attack. */
  readonly attackTraits: readonly AttackTrait[];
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

export interface ActionUses {
  readonly used: number;
  readonly max: number;
  /** "Once per long rest" */
  readonly label: string;
}

export interface ActionSwitch {
  readonly on: boolean;
  /** Why it can't be switched on now. */
  readonly blocked: string | null;
  /** Switching it on by hand spends a use, because no button does. */
  readonly marksUse: boolean;
}

/** What the player answered on the way to pressing a button. */
export interface PressChoice {
  readonly amount?: number;
  readonly trait?: WeaponTrait;
  readonly advantage?: AdvantageState;
  /** The total rolled, for a button that `needsRollTotal`. */
  readonly rollTotal?: number;
}

/** Absolute values for the sheet's PUT, holding only what changed. */
export type SheetUpdate = Pick<
  UpdateCharacterSheetRequest,
  'hopeMarked' | 'stressMarked' | 'hitPointMarked' | 'armorMarked' | 'featureActionStates' | 'cardTokens'
>;

/** The dice tray's options for showing a card's roll. */
export interface CardRollRequest extends RollRequest {
  readonly takeHighest?: boolean;
  readonly showDice?: boolean;
  readonly damageType?: Exclude<DamageType, 'PHYSICAL_AND_MAGIC'>;
  readonly reaction?: boolean;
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
}
