import { EncounterResponse } from '../../models/encounter-api.model';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { fightName } from '../../utils/fight-name.utils';

export type ChoiceState = 'inProgress' | 'ready' | 'finished';
/** `start` is also "Start again", which leaves the finished fight as it is. */
export type ChoiceAction = 'open' | 'start' | 'reopen' | 'restart';

/** One encounter to choose, with the fight that its buttons are about. */
export interface EncounterChoice {
  readonly encounterId: number;
  readonly name: string;
  readonly state: ChoiceState;
  /** Missing when it is ready. */
  readonly run?: EncounterRunResponse;
  /** Only for an encounter the GM made. Nobody else may edit it or start it again. */
  readonly own?: EncounterResponse;
}

export interface PickedChoice {
  readonly choice: EncounterChoice;
  readonly action: ChoiceAction;
}

export interface ChoiceGroup {
  readonly state: ChoiceState;
  readonly choices: readonly EncounterChoice[];
}

/**
 * Every encounter once: in progress if it has a fight in progress, else finished if it has any fight,
 * else ready. Groups without an encounter are left out. In a campaign, only its own encounters are ready.
 *
 * @param runs newest first
 * @param shownRunId the fight on screen, which stands for its encounter if it has several like it
 * @param campaignId the campaign whose fights `runs` are, if the list is of one
 */
export function groupChoices(
  encounters: readonly EncounterResponse[],
  runs: readonly EncounterRunResponse[],
  shownRunId: number | null,
  campaignId?: number,
): ChoiceGroup[] {
  const own = new Map(encounters.map(encounter => [encounter.id, encounter]));
  const fought = [...new Set(runs.map(({ encounterId }) => encounterId))].map((encounterId): EncounterChoice => {
    const run = pickFight(runs.filter(each => each.encounterId === encounterId), shownRunId);
    const encounter = own.get(encounterId);
    return {
      encounterId,
      name: encounter?.name ?? fightName(run),
      state: run.status === 'ACTIVE' ? 'inProgress' : 'finished',
      run,
      own: encounter,
    };
  });
  const foughtIds = new Set(fought.map(({ encounterId }) => encounterId));
  const ready = encounters
    .filter(encounter => !foughtIds.has(encounter.id) && (campaignId === undefined || encounter.campaignId === campaignId))
    .map((encounter): EncounterChoice => ({ encounterId: encounter.id, name: encounter.name, state: 'ready', own: encounter }));

  const groups: ChoiceGroup[] = [
    { state: 'inProgress', choices: fought.filter(({ state }) => state === 'inProgress') },
    { state: 'ready', choices: newestFirst(ready, ({ own: encounter }) => encounter?.lastModifiedAt) },
    { state: 'finished', choices: newestFirst(fought.filter(({ state }) => state === 'finished'), ({ run }) => run?.endedAt) },
  ];
  return groups.filter(({ choices }) => choices.length > 0);
}

/** @param runs of one encounter, at least one */
function pickFight(runs: readonly EncounterRunResponse[], shownRunId: number | null): EncounterRunResponse {
  const inProgress = runs.filter(({ status }) => status === 'ACTIVE');
  const candidates = inProgress.length > 0 ? inProgress : newestFirst(runs, ({ endedAt }) => endedAt);
  return candidates.find(({ id }) => id === shownRunId) ?? candidates[0];
}

/** The server's times sort as text. */
function newestFirst<T>(items: readonly T[], time: (item: T) => string | undefined): T[] {
  return [...items].sort((a, b) => (time(b) ?? '').localeCompare(time(a) ?? ''));
}
