import { CreateEncounterRequest, EncounterResponse } from '../../../shared/models/encounter-api.model';
import { hiddenShare } from '../../../shared/utils/battle-points.utils';
import { SavedPoints, visibleTypes } from './draft-budget';
import { heldText, toSavedBudget } from './encounter-builder.mapper';
import { FightCopy } from './fight.model';

/** What was on screen when a save was sent, to compare with once the answer is here. */
export interface SentDraft {
  payload: CreateEncounterRequest;
  text: string;
  budgetInputs: string;
  roster: readonly FightCopy[];
}

/** What the server is known to hold. */
export interface SavedEncounter extends SavedPoints {
  text: string;
  /** The same as the server answered it, to tell when someone else has changed it. */
  held: string;
  name: string;
  campaignId?: number;
  /** An encounter can be saved without a party size. The screen then works with the default. */
  lacksPartySize?: boolean;
  /** When the server last saw it edited. */
  editedAt?: string;
}

/**
 * The server refuses a campaign the user no longer runs, so it is only sent when it changed, or when it is
 * not known which one the server has.
 */
export function onlyChangedCampaign(
  payload: CreateEncounterRequest, saved: SavedEncounter, isUnknown: boolean,
): { payload: CreateEncounterRequest; clearsCampaign: boolean } {
  const { campaignId, ...rest } = payload;
  const isSame = !isUnknown && campaignId === saved.campaignId;
  return {
    payload: isSame ? rest : payload,
    /** The campaign was taken away, which has to be said outright. */
    clearsCampaign: campaignId === undefined && !isSame,
  };
}

export function savedFrom(sent: SentDraft, response: EncounterResponse): SavedEncounter {
  return {
    text: sent.text,
    held: heldText(response),
    name: sent.payload.name,
    campaignId: response.campaignId ?? undefined,
    lacksPartySize: response.partySize == null,
    editedAt: response.lastModifiedAt,
    budgetInputs: sent.budgetInputs,
    // Without a party size the server has worked with none, and the numbers are for another fight.
    budget: response.partySize == null ? undefined : toSavedBudget(response),
    hidden: hiddenShare(visibleTypes(sent.roster), response.partySize ?? 0, toSavedBudget(response)),
  };
}
