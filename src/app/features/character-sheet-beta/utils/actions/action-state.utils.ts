import {
  CardTokens,
  FeatureActionResponse,
  FeatureActionState,
  FeatureActionStateUpdate,
} from '../../../../shared/models/feature-action-api.model';
import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import { ActionSource, SheetUpdate } from '../../models/card-action.model';
import { isTokenStep } from './action-steps.utils';
import { MAX_TOKENS } from './pool.utils';

type StateValues = Pick<FeatureActionState, 'used' | 'active'>;

/** What is saved for the action, without a use or a switch that an admin edit has since removed. */
export function savedState(action: FeatureActionResponse, source: ActionSource): StateValues {
  const saved = source.states.find(state => state.actionId === action.id);
  return {
    used: action.usesMax === undefined ? 0 : (saved?.used ?? 0),
    active: action.actionType === 'TOGGLE' && (saved?.active ?? false),
  };
}

export function isUsedUp(action: FeatureActionResponse, source: ActionSource): boolean {
  return action.usesMax !== undefined && savedState(action, source).used >= action.usesMax;
}

/** True for a standing effect: always there, or switched on. */
export function isInEffect(action: FeatureActionResponse, source: ActionSource): boolean {
  return action.actionType === 'PASSIVE' || savedState(action, source).active;
}

/**
 * Saves `change` for one action, sending only what differs. Sending an unchanged count back can
 * fail the whole save, because an admin may have lowered the limit since it was recorded.
 */
export function stateUpdate(
  action: FeatureActionResponse,
  source: ActionSource,
  change: Partial<StateValues>,
): SheetUpdate {
  const saved = savedState(action, source);
  const { used, active } = { ...saved, ...change };
  const changed = { ...(used !== saved.used && { used }), ...(active !== saved.active && { active }) };
  if (Object.keys(changed).length === 0) return {};
  return { featureActionStates: [{ cardId: source.cardId, actionId: action.id, ...changed }] };
}

/** Sets how many uses are spent, for a player correcting the count. */
export function usesUpdate(action: FeatureActionResponse, source: ActionSource, used: number): SheetUpdate {
  return stateUpdate(action, source, { used: clamp(used, action.usesMax ?? 0) });
}

/** True when the card needs a token counter. A countdown uses the same one. */
export function tracksTokens(source: ActionSource): boolean {
  return source.tokens > 0 || source.actions.some(action => action.steps.some(isTokenStep));
}

export function tokensUpdate(source: ActionSource, tokens: number): SheetUpdate {
  return { cardTokens: [{ cardId: source.cardId, tokens: clamp(tokens, MAX_TOKENS) }] };
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}

/** Joins the updates of several cards into one request. */
export function mergeUpdates(updates: readonly SheetUpdate[]): SheetUpdate {
  const featureActionStates = updates.flatMap(update => update.featureActionStates ?? []);
  const cardTokens = updates.flatMap(update => update.cardTokens ?? []);
  return {
    ...(featureActionStates.length > 0 && { featureActionStates }),
    ...(cardTokens.length > 0 && { cardTokens }),
  };
}

/** The sheet as if the player had switched every effect off. Only for working out numbers, never for saving. */
export function withEffectsPaused(raw: CharacterSheetResponse): CharacterSheetResponse {
  return { ...raw, featureActionStates: raw.featureActionStates?.map(state => ({ ...state, active: false })) };
}

/** What the sheet shows for `update`: the values it changes, with each list complete again. */
export function shownValues(raw: CharacterSheetResponse, update: SheetUpdate): Partial<CharacterSheetResponse> {
  const { featureActionStates, cardTokens, ...resources } = update;
  return {
    ...resources,
    ...(featureActionStates && { featureActionStates: withStates(raw.featureActionStates ?? [], featureActionStates) }),
    ...(cardTokens && { cardTokens: withTokens(raw.cardTokens ?? [], cardTokens) }),
  };
}

function withStates(
  saved: readonly FeatureActionState[],
  changed: readonly FeatureActionStateUpdate[],
): FeatureActionState[] {
  const isFor = (a: FeatureActionStateUpdate) => (b: FeatureActionStateUpdate) =>
    a.cardId === b.cardId && a.actionId === b.actionId;
  return [
    ...saved.filter(state => !changed.some(isFor(state))),
    ...changed.map(entry => ({ ...(saved.find(isFor(entry)) ?? { used: 0, active: false }), ...entry })),
  ];
}

function withTokens(saved: readonly CardTokens[], changed: readonly CardTokens[]): CardTokens[] {
  return [...saved.filter(({ cardId }) => !changed.some(entry => entry.cardId === cardId)), ...changed];
}
