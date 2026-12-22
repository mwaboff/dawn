import { DamageType, DiceType, WeaponRange, WeaponTrait } from './weapon-api.model';

/** What a feature lets a character do, sent on each feature when `expand` includes `actions`. */

export type FeatureActionType = 'ACTIVE' | 'PASSIVE' | 'TOGGLE' | 'REACTION' | 'ONE_TIME_CHOICE';

export type ResetCadence =
  | 'ANY_REST'
  | 'LONG_REST'
  | 'SHORT_REST'
  | 'SESSION'
  | 'SCENE'
  | 'GM_TURN'
  | 'PERMANENT';

export type FeatureStepType =
  | 'SPEND_RESOURCE'
  | 'GAIN_RESOURCE'
  | 'CLEAR_RESOURCE'
  | 'ROLL'
  | 'DAMAGE'
  | 'APPLY_CONDITION'
  | 'MODIFY_STAT'
  | 'NARRATIVE'
  | 'SUMMON'
  | 'GRANT_SPOTLIGHT'
  | 'PLAYER_CHOICE'
  | 'CRAFT'
  | 'NEGATE_EFFECT'
  | 'RECLASSIFY_OUTCOME';

export type StepActor = 'SELF' | 'TARGET' | 'ALLY' | 'EACH_CREATURE_IN_AREA' | 'GM';

export type StepRollType = 'SPELLCAST' | 'ATTACK' | 'TRAIT' | 'REACTION' | 'FLAT';

/** With neither a count nor a count expression, the count is the character's Proficiency. */
export interface StepDamageResponse {
  diceCount?: number;
  diceCountExpression?: string;
  diceType: DiceType;
  modifier?: number;
  modifierExpression?: string;
  damageType?: DamageType;
}

export interface StepModifierConditionResponse {
  stat: 'STRESS_UNMARKED' | 'HIT_POINTS_UNMARKED' | 'HOPE' | 'EQUIPPED_ARMOR';
  comparator: 'EQ' | 'NEQ' | 'LT' | 'LTE' | 'GT' | 'GTE';
  value: number;
}

/** Has either a fixed `value` or a `valueSource`, a number to read from the sheet. */
export interface StepModifierResponse {
  target: string;
  operation: 'ADD' | 'SET' | 'MULTIPLY';
  value?: number;
  valueSource?: 'HALF_AGILITY' | 'SPELLCAST_TRAIT' | 'PROFICIENCY' | 'STRESS_MARKED';
  condition?: StepModifierConditionResponse;
}

export interface StepMaterialResponse {
  resource?: string;
  amount: number;
  text?: string;
}

export interface FeatureActionStepResponse {
  /** Changes on every admin edit or import, so never save it. The action's ID is stable. */
  id: number;
  stepType: FeatureStepType;
  rendersChip: boolean;
  repeatable?: boolean;
  resource?: string;
  amount?: number;
  amountExpression?: string;
  payer?: StepActor;
  roller?: StepActor;
  rollType?: StepRollType;
  trait?: WeaponTrait;
  difficulty?: number;
  damage?: StepDamageResponse;
  damageScale?: 'FULL' | 'HALF';
  aggregation?: 'SUM' | 'MAX';
  conditionApplied?: string;
  isTemporary?: boolean;
  substitutesFor?: string;
  range?: Exclude<WeaponRange, 'OUT_OF_RANGE'>;
  modifier?: StepModifierResponse;
  choiceGroup?: string;
  choiceOption?: string;
  choicePicks?: number;
  choicePicksExpression?: string;
  choiceAllowRepeats?: boolean;
  materials?: StepMaterialResponse[];
}

export interface FeatureActionResponse {
  id: number;
  actionType: FeatureActionType;
  label?: string;
  resetCadence?: ResetCadence;
  usesMax?: number;
  usesMaxExpression?: string;
  /** Set when only that outcome of the roll spends a use. */
  consumesUseOn?: 'SUCCESS' | 'FAILURE';
  /** The rest or new session that ends the effect and clears the tokens this action placed. */
  endsOn?: Extract<ResetCadence, 'ANY_REST' | 'LONG_REST' | 'SESSION'>;
  requiresGm?: boolean;
  vaultOnUse?: boolean;
  /** The loadout must hold `minCount` cards of `domain`. */
  synergyGate?: { domainId: number; domain: string; minCount: number };
  steps: FeatureActionStepResponse[];
}

/** A step as admins read and write it. Its ID is ignored when sent. */
export interface AdminActionStep extends Omit<FeatureActionStepResponse, 'id'> {
  id?: number;
  text?: string;
}

/** An action as admins read and write it. Sent without an ID, it is added as a new one. */
export interface AdminFeatureAction extends Omit<FeatureActionResponse, 'id' | 'synergyGate' | 'steps'> {
  id?: number;
  trigger?: string;
  expiresOn?: string;
  notes?: string;
  synergyGate?: { domainId?: number; domain: string; minCount: number };
  steps: AdminActionStep[];
}

/** What a character has saved for one action on one card. No entry means unused and off. */
export interface FeatureActionState {
  cardId: number;
  actionId: number;
  used: number;
  active: boolean;
}

/**
 * New values for one entry, not differences. `used` is only allowed on an action with a use limit,
 * and `active` only on a `TOGGLE`.
 */
export type FeatureActionStateUpdate =
  Pick<FeatureActionState, 'cardId' | 'actionId'> & Partial<Pick<FeatureActionState, 'used' | 'active'>>;

/** The tokens on one card. No entry means none. */
export interface CardTokens {
  cardId: number;
  tokens: number;
}
