import { EncounterRunResponse } from '../models/encounter-run-api.model';

/** What to call a fight on screen: the name of its encounter, if the GM may see it. */
export function fightName(run: Pick<EncounterRunResponse, 'encounterName'>): string {
  return run.encounterName ?? 'Unnamed encounter';
}
