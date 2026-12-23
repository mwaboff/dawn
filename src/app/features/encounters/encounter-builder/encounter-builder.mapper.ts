import { mapAdversaryToAdversaryData } from '../../../shared/mappers/adversary.mapper';
import { mapEnvironmentToCardData } from '../../../shared/mappers/environment.mapper';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import {
  CreateEncounterRequest,
  EncounterAdjustmentFlags,
  EncounterResponse,
} from '../../../shared/models/encounter-api.model';
import { BattlePointAdjustments } from '../../../shared/utils/battle-points.utils';
import { EncounterRosterInstance } from './models/encounter-roster-instance.model';

/** Bridges the meter's short-form calculator keys onto the API's `adjustmentX` boolean fields. */
export function toApiAdjustments(local: BattlePointAdjustments): EncounterAdjustmentFlags {
  return {
    adjustmentEasier: !!local.easier,
    adjustmentTwoPlusSolos: !!local.twoPlusSolos,
    adjustmentBonusDamage: !!local.bonusDamage,
    adjustmentLowerTier: !!local.lowerTier,
    adjustmentNoElites: !!local.noElites,
    adjustmentHarder: !!local.harder,
  };
}

export function fromApiAdjustments(response: EncounterResponse): BattlePointAdjustments {
  return {
    easier: response.adjustmentEasier,
    twoPlusSolos: response.adjustmentTwoPlusSolos,
    bonusDamage: response.adjustmentBonusDamage,
    lowerTier: response.adjustmentLowerTier,
    noElites: response.adjustmentNoElites,
    harder: response.adjustmentHarder,
  };
}

export interface EncounterBuilderFormState {
  name: string;
  description: string;
  partySize: number;
  adjustments: BattlePointAdjustments;
  environmentId: number | undefined;
  roster: EncounterRosterInstance[];
}

export function buildEncounterPayload(state: EncounterBuilderFormState): CreateEncounterRequest {
  return {
    name: state.name.trim(),
    // Sent even when empty: the server reads a missing description as "leave it alone".
    description: state.description.trim(),
    environmentId: state.environmentId,
    partySize: state.partySize,
    ...toApiAdjustments(state.adjustments),
    adversaries: state.roster.map(i => ({
      adversaryId: i.adversaryId,
      label: i.label,
      tierOverride: i.tierOverride,
    })),
  };
}

/** The loaded encounter's environment, for display in the roster. Needs `?expand=environment`. */
export function mapResponseToEnvironmentCard(response: EncounterResponse): CardData | undefined {
  return response.environment ? mapEnvironmentToCardData(response.environment) : undefined;
}

/**
 * The loaded encounter's roster. Needs `?expand=adversaryDetails`: an instance without adversary
 * data is dropped rather than rendered broken.
 */
export function mapResponseToRosterInstances(response: EncounterResponse): EncounterRosterInstance[] {
  const sorted = response.adversaries.slice().sort((a, b) => a.displayOrder - b.displayOrder);
  const instances: EncounterRosterInstance[] = [];

  sorted.forEach(entry => {
    if (!entry.adversary) return;
    const adversary = mapAdversaryToAdversaryData(entry.adversary);

    instances.push({
      localId: String(entry.id),
      adversaryId: entry.adversaryId,
      adversary,
      ...(entry.label !== undefined ? { label: entry.label } : {}),
      ...(entry.tierOverride !== undefined ? { tierOverride: entry.tierOverride } : {}),
      displayOrder: entry.displayOrder,
    });
  });

  return instances;
}
