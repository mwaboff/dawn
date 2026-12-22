import {
  FeatureActionResponse,
  FeatureActionStepResponse,
} from '../../../../../shared/models/feature-action-api.model';
import { ActionSheet, ActionSource } from '../../../models/card-action.model';

/** Invented steps and cards for the action specs. This repo is public, so no rulebook text. */

type Extra = Partial<FeatureActionStepResponse>;

/** Step IDs don't matter to the rules, so every step shares one. */
function step(base: Omit<FeatureActionStepResponse, 'id' | 'rendersChip'>, extra: Extra): FeatureActionStepResponse {
  return { id: 1, rendersChip: true, ...base, ...extra };
}

/** A number is a fixed amount; text is one the player, a roll or the card decides. */
function amountOf(amount: number | string): Extra {
  return typeof amount === 'number' ? { amount } : { amountExpression: amount };
}

export const spend = (resource: string, amount: number | string = 1, extra: Extra = {}) =>
  step({ stepType: 'SPEND_RESOURCE', payer: 'SELF', resource, ...amountOf(amount) }, extra);

export const gain = (resource: string, amount: number | string = 1, extra: Extra = {}) =>
  step({ stepType: 'GAIN_RESOURCE', payer: 'SELF', resource, ...amountOf(amount) }, extra);

export const clear = (resource: string, amount: number | string = 1, extra: Extra = {}) =>
  step({ stepType: 'CLEAR_RESOURCE', payer: 'SELF', resource, ...amountOf(amount) }, extra);

export const roll = (rollType: FeatureActionStepResponse['rollType'], extra: Extra = {}) =>
  step({ stepType: 'ROLL', roller: 'SELF', rollType }, extra);

export const damage = (dice: FeatureActionStepResponse['damage'], extra: Extra = {}) =>
  step({ stepType: 'DAMAGE', roller: 'SELF', payer: 'TARGET', damage: dice }, extra);

export const modify = (modifier: FeatureActionStepResponse['modifier'], extra: Extra = {}) =>
  step({ stepType: 'MODIFY_STAT', payer: 'SELF', modifier }, { rendersChip: false, ...extra });

export function action(
  steps: FeatureActionStepResponse[],
  extra: Partial<FeatureActionResponse> = {},
): FeatureActionResponse {
  return { id: 41, actionType: 'ACTIVE', steps, ...extra };
}

export function source(
  actions: FeatureActionResponse | FeatureActionResponse[],
  extra: Partial<ActionSource> = {},
): ActionSource {
  return { cardId: 7, name: 'Lantern Wall', actions: [actions].flat(), states: [], tokens: 0, ...extra };
}

export const saved = (values: { used?: number; active?: boolean }, actionId = 41) =>
  ({ cardId: 7, actionId, used: 0, active: false, ...values });

export function sheet(extra: Partial<ActionSheet> = {}): ActionSheet {
  return {
    hopeMarked: 4,
    hopeMax: 6,
    stressMarked: 2,
    stressMax: 6,
    hitPointMarked: 3,
    hitPointMax: 7,
    armorMarked: 1,
    armorMax: 4,
    armorEquipped: true,
    proficiency: 2,
    traits: { AGILITY: 3, STRENGTH: 1, FINESSE: 0, INSTINCT: 2, PRESENCE: 2, KNOWLEDGE: -1 },
    spellcastTrait: 3,
    attackTraits: [{ label: 'Oak Club (Strength)', trait: 'STRENGTH' }],
    attackBonuses: [],
    damageBonuses: [],
    loadoutDomains: ['Ember', 'Ember', 'Tide'],
    vaultDomains: ['Ember'],
    ...extra,
  };
}
