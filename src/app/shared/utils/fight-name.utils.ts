import { EncounterRunResponse } from '../models/encounter-run-api.model';

/** What to call a fight on screen: the name of its encounter, if the GM may see it. */
export function fightName(run: Pick<EncounterRunResponse, 'encounterName'>): string {
  return run.encounterName ?? 'Unnamed encounter';
}

/** How a fight is going, such as "6 of 10 standing". */
export function fightStanding({ adversaries }: Pick<EncounterRunResponse, 'adversaries'>): string {
  if (adversaries.length === 0) return 'No adversaries';
  return `${adversaries.filter(row => !row.isDefeated).length} of ${adversaries.length} standing`;
}
