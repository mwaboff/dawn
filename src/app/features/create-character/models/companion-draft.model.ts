import { CreateCompanionRequest } from '../../../shared/models/companion-api.model';
import { Experience } from '../../../shared/models/experience.model';

/**
 * A companion assembled during character creation, before the character sheet -- and therefore
 * its `characterSheetId` -- exists yet. `characterSheetId` is filled in at submission time, once
 * `CreateCharacter.createCompanionFromDraft` has the newly-created sheet's id in hand.
 *
 * Holds whatever the Companion step's form currently contains, complete or not, so half-filled work
 * survives leaving the step. `isCompanionDraftReady` decides whether it is complete enough to
 * create; until then the step stays open. Skipping the companion means having no draft at all.
 */
export interface CompanionDraft {
  payload: Omit<CreateCompanionRequest, 'characterSheetId'>;
  experiences: Experience[];
  /** True when a filled-in value breaks a limit the API enforces. A field that is merely blank does
   * not count: `isCompanionDraftReady` covers those. */
  hasInvalidValues?: boolean;
}
