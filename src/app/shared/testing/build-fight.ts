import { AdversaryApiResponse } from '../models/adversary-api.model';
import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../models/encounter-run-api.model';

export function buildStatBlock(overrides: Partial<AdversaryApiResponse> = {}): AdversaryApiResponse {
  return {
    id: 10,
    name: 'Marsh Warden',
    tier: 1,
    adversaryType: 'STANDARD',
    difficulty: 12,
    majorThreshold: 5,
    severeThreshold: 9,
    ...overrides,
  };
}

/** An adversary in a fight, without marks. */
export function buildRunAdversary(overrides: Partial<EncounterRunAdversaryResponse> = {}): EncounterRunAdversaryResponse {
  return {
    id: 1,
    adversaryId: 10,
    adversary: buildStatBlock(),
    hitPointsMarked: 0,
    hitPointMax: 3,
    stressMarked: 0,
    stressMax: 2,
    tokens: 0,
    spotlightsTaken: 0,
    conditions: [],
    isDefeated: false,
    displayOrder: 0,
    ...overrides,
  };
}

/** As many Minions of one kind as there are ids. */
export function buildMinions(...ids: number[]): EncounterRunAdversaryResponse[] {
  const adversary = buildStatBlock({ id: 20, name: 'Reed Imp', adversaryType: 'MINION' });
  return ids.map(id => buildRunAdversary({ id, adversaryId: 20, adversary, hitPointMax: 1, stressMax: 1, displayOrder: id }));
}

export function buildRun(overrides: Partial<EncounterRunResponse> = {}): EncounterRunResponse {
  return {
    id: 5,
    encounterId: 1,
    startedById: 1,
    status: 'ACTIVE',
    startedAt: '2026-01-01T00:00:00Z',
    adversaries: [buildRunAdversary()],
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}
