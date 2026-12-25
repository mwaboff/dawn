import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';

type EncounterStanding = 'new' | 'inProgress' | 'ended';

/** Where an encounter stands, and what the button for its fight is called. */
export interface EncounterFight {
  readonly state: EncounterStanding;
  readonly label: string;
  /** The fight in progress, which the button opens. Without one the button starts a fight. */
  readonly run?: EncounterRunResponse;
}

const LABELS: Record<EncounterStanding, string> = { new: 'Start fight', inProgress: 'Open fight', ended: 'Start again' };

/** Only fights in the encounter's own campaign count, or without one if it has none. */
export function encounterFight(
  encounterId: number | null, campaignId: number | null | undefined, runs: readonly EncounterRunResponse[],
): EncounterFight {
  const own = runs.filter(run => run.encounterId === encounterId && (run.campaignId ?? undefined) === (campaignId ?? undefined));
  const run = own.find(({ status }) => status === 'ACTIVE');
  const state = run ? 'inProgress' : own.length > 0 ? 'ended' : 'new';
  return { state, label: LABELS[state], run };
}
