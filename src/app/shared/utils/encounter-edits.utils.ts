import { EncounterResponse } from '../models/encounter-api.model';
import { EncounterRunResponse } from '../models/encounter-run-api.model';

interface Copy {
  readonly adversaryId: number;
  readonly label?: string;
  readonly tierOverride?: number;
}

/** A fight keeps its own copy of the adversaries, so an edit of the encounter doesn't show in it. */
export function isEditedSince(run: EncounterRunResponse, encounter: EncounterResponse): boolean {
  // The server's time of the last edit does not move when only the adversaries change.
  return encounter.lastModifiedAt > run.startedAt || roster(run.adversaries) !== roster(encounter.adversaries);
}

/** The same text for the same adversaries, in whatever order. */
function roster(adversaries: readonly Copy[]): string {
  return adversaries
    .map(({ adversaryId, label, tierOverride }) => JSON.stringify([adversaryId, label ?? '', tierOverride ?? 0]))
    .sort()
    .join();
}
