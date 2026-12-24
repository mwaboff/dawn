import { HttpErrorResponse } from '@angular/common/http';

import { EncounterRunResponse } from '../../models/encounter-run-api.model';

/** The state of the fight, its encounter or its campaign doesn't allow it. The server doesn't say which in a form the app can read. */
export function isRefused(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 400;
}

/** Why a fight can't be reopened, in words for the GM. */
export class ReopenRefused extends Error {
  constructor(
    message: string,
    /** The one in progress that is in the way. */
    readonly otherFight?: EncounterRunResponse,
  ) {
    super(message);
  }
}

/** Follows the question "Restart Mill cellar?". */
export const RESTART_CONSEQUENCES = 'This clears all HP, Stress, conditions, spotlights, tokens and notes, and brings back everyone who was defeated. '
  + 'Adversaries added during the fight are taken out. Changes saved to the encounter since then come in. '
  + "You can't undo this.";

export function startFailedText(name: string, error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return `You don't run the campaign of ${name} any more, so its fight can't start there. Choose another campaign for it, or none.`;
  }
  return isRefused(error) ? `${name} can't be started, because the campaign has ended.` : `Couldn't start ${name}.`;
}

export function failedRestartText(name: string, error: unknown): string {
  return isRefused(error)
    ? `${name} can't be restarted. The encounter was deleted, or its campaign has ended.`
    : `Couldn't restart ${name}.`;
}
