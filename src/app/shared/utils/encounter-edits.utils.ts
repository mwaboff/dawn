import { EncounterRunResponse } from '../models/encounter-run-api.model';

/**
 * A fight keeps its own copy of the adversaries, so an edit of the encounter doesn't show in it. The server's
 * times sort as text. Without a time of the last edit, nothing is known to have changed.
 */
export function isEditedSince(run: EncounterRunResponse, editedAt: string | undefined): boolean {
  return editedAt !== undefined && editedAt > run.startedAt;
}
