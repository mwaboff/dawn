import { FeatureActionResponse, ResetCadence } from '../../../../shared/models/feature-action-api.model';
import { ActionSource, BreakKind, BreakResult, BreakSummaryLine, SheetUpdate } from '../../models/card-action.model';
import { isTokenStep } from './action-steps.utils';
import { mergeUpdates, savedState, stateUpdate, tokensUpdate } from './action-state.utils';

/** What each kind of break ends and refreshes. A long rest does everything a short rest does. */
const CADENCES: Readonly<Record<BreakKind, readonly ResetCadence[]>> = {
  short: ['ANY_REST', 'SHORT_REST'],
  long: ['ANY_REST', 'SHORT_REST', 'LONG_REST'],
  session: ['SESSION'],
};

/** Moving a card to the vault switches its effects off. Spent uses and tokens stay. */
export function vaultUpdate(sources: readonly ActionSource[]): SheetUpdate {
  return mergeUpdates(sources.flatMap(source =>
    source.actions.map(action => stateUpdate(action, source, { active: false })),
  ));
}

/** What a rest or a new session changes. Pass every card the character holds, vaulted ones too. */
export function takeBreak(kind: BreakKind, sources: readonly ActionSource[]): BreakResult {
  const outcomes = sources.map(source => breakFor(kind, source));
  return {
    update: mergeUpdates(outcomes.map(outcome => outcome.update)),
    summary: outcomes.flatMap(outcome => outcome.line ?? []),
    stillActive: outcomes.filter(outcome => outcome.stillActive).map(outcome => outcome.name),
  };
}

function breakFor(
  kind: BreakKind,
  source: ActionSource,
): { name: string; update: SheetUpdate; line: BreakSummaryLine | null; stillActive: boolean } {
  const ends = (action: FeatureActionResponse) => includes(kind, action.endsOn);
  const active = source.actions.filter(action => savedState(action, source).active);
  const ended = active.filter(ends);
  const refreshed = source.actions.filter(action =>
    includes(kind, action.resetCadence) && savedState(action, source).used > 0);
  const clearsTokens = source.tokens > 0 && source.actions.some(action => ends(action) && placesTokens(action));

  const details = [
    ended.length > 0 && 'effect ends',
    clearsTokens && `loses ${source.tokens} ${source.tokens === 1 ? 'token' : 'tokens'}`,
    refreshed.length > 0 && 'can be used again',
  ].filter(detail => detail !== false);

  return {
    name: source.name,
    update: mergeUpdates([
      ...source.actions.map(action => stateUpdate(action, source, {
        ...(ended.includes(action) && { active: false }),
        ...(refreshed.includes(action) && { used: 0 }),
      })),
      clearsTokens ? tokensUpdate(source, 0) : {},
    ]),
    line: details.length > 0 ? { title: source.name, detail: details.join(', ') } : null,
    stillActive: active.length > ended.length,
  };
}

function includes(kind: BreakKind, cadence: ResetCadence | undefined): boolean {
  return cadence !== undefined && CADENCES[kind].includes(cadence);
}

function placesTokens(action: FeatureActionResponse): boolean {
  return action.steps.some(step => step.stepType === 'GAIN_RESOURCE' && isTokenStep(step));
}
