import { mapAdversaryToAdversaryData } from '../../../shared/mappers/adversary.mapper';
import { mapEnvironmentToCardData } from '../../../shared/mappers/environment.mapper';
import { CardData, RESTRICTED_CARD_TITLE } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { CreateEncounterRequest, EncounterResponse } from '../../../shared/models/encounter-api.model';
import { BattleBudget, ChosenAdjustments } from '../../../shared/utils/battle-points.utils';
import { DEFAULT_PARTY_SIZE } from '../../../shared/utils/party.utils';
import { inFight } from './fight-roster.utils';
import { FightCopy } from './fight.model';

/** What the builder asks to have filled in when it reads an encounter. */
export const BUILDER_EXPAND = 'environment,adversaryDetails';

export function toChosenAdjustments(response: EncounterResponse): ChosenAdjustments {
  return {
    easier: response.adjustmentEasier,
    harder: response.adjustmentHarder,
    bonusDamage: response.adjustmentBonusDamage,
    lowerTier: response.adjustmentLowerTier,
  };
}

/** The server's own numbers for the encounter as it is saved. */
export function toSavedBudget(response: EncounterResponse): BattleBudget {
  const { spentBattlePoints: spent, suggestedBattlePoints: suggested } = response;
  return {
    spent,
    suggested,
    left: suggested - spent,
    adjustments: {
      ...toChosenAdjustments(response),
      twoPlusSolos: response.adjustmentTwoPlusSolos,
      noElites: response.adjustmentNoElites,
    },
  };
}

export interface EncounterBuilderFormState {
  name: string;
  description: string;
  partySize: number;
  adjustments: ChosenAdjustments;
  environmentId: number | undefined;
  campaignId: number | undefined;
  tier: number | undefined;
  roster: readonly FightCopy[];
}

export function buildEncounterPayload(state: EncounterBuilderFormState): CreateEncounterRequest {
  return {
    name: state.name.trim(),
    // Sent even when empty: the server reads a missing description as "leave it alone".
    description: state.description.trim(),
    environmentId: state.environmentId,
    campaignId: state.campaignId,
    tier: state.tier,
    partySize: state.partySize,
    // The server works out the other two adjustments from the roster.
    adjustmentEasier: !!state.adjustments.easier,
    adjustmentHarder: !!state.adjustments.harder,
    adjustmentBonusDamage: !!state.adjustments.bonusDamage,
    adjustmentLowerTier: !!state.adjustments.lowerTier,
    adversaries: inFight(state.roster).map(({ adversaryId, label, tierOverride }) => ({ adversaryId, label, tierOverride })),
  };
}

/** What the server holds of an encounter, written as `buildEncounterPayload` writes the form, to compare the two. */
export function heldText(response: EncounterResponse): string {
  return JSON.stringify(buildEncounterPayload({
    name: response.name,
    description: response.description ?? '',
    partySize: response.partySize ?? DEFAULT_PARTY_SIZE,
    adjustments: toChosenAdjustments(response),
    environmentId: response.environmentId,
    campaignId: response.campaignId ?? undefined,
    tier: response.tier ?? undefined,
    roster: mapResponseToRoster(response),
  }));
}

/** The loaded encounter's environment. Needs `?expand=environment`. */
export function mapResponseToEnvironmentCard(response: EncounterResponse): CardData | undefined {
  return response.environment ? mapEnvironmentToCardData(response.environment) : undefined;
}

/**
 * The loaded encounter's roster, in its saved order. Needs `?expand=adversaryDetails`. An entry without
 * adversary data is kept like one the user may not see: leaving it out would delete it on the next save.
 */
export function mapResponseToRoster(response: EncounterResponse): FightCopy[] {
  return [...response.adversaries]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map(({ id, adversaryId, adversary, label, tierOverride }) => ({
      localId: String(id),
      adversaryId,
      adversary: adversary
        ? mapAdversaryToAdversaryData(adversary)
        : { id: adversaryId, name: RESTRICTED_CARD_TITLE, restricted: true },
      ...(label !== undefined && { label }),
      ...(tierOverride !== undefined && { tierOverride }),
    }));
}
