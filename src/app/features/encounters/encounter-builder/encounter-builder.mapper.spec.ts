import {
  buildEncounterPayload,
  mapResponseToEnvironmentCard,
  mapResponseToRoster,
  toChosenAdjustments,
  toSavedBudget,
} from './encounter-builder.mapper';
import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EnvironmentResponse } from '../../../shared/models/environment-api.model';
import { AdversaryApiResponse } from '../../../shared/models/adversary-api.model';
import { FightCopy } from './fight.model';

function buildEncounterResponse(overrides: Partial<EncounterResponse> = {}): EncounterResponse {
  return {
    id: 1,
    name: 'Goblin Ambush',
    isOfficial: false,
    isPublic: false,
    creatorId: 1,
    adversaries: [],
    adjustmentEasier: false,
    adjustmentTwoPlusSolos: false,
    adjustmentBonusDamage: false,
    adjustmentLowerTier: false,
    adjustmentNoElites: false,
    adjustmentHarder: false,
    suggestedBattlePoints: 14,
    spentBattlePoints: 0,
    createdAt: '2026-01-01T00:00:00',
    lastModifiedAt: '2026-01-01T00:00:00',
    ...overrides,
  };
}

function buildAdversaryApiResponse(overrides: Partial<AdversaryApiResponse> = {}): AdversaryApiResponse {
  return { id: 5, name: 'Goblin Scout', tier: 1, adversaryType: 'MINION', ...overrides };
}

describe('toChosenAdjustments', () => {
  it('leaves out the two that follow from the roster', () => {
    const response = buildEncounterResponse({ adjustmentHarder: true, adjustmentLowerTier: true, adjustmentNoElites: true });

    expect(toChosenAdjustments(response)).toEqual({ easier: false, harder: true, bonusDamage: false, lowerTier: true });
  });
});

describe('toSavedBudget', () => {
  it('takes over the numbers of the server', () => {
    const response = buildEncounterResponse({ spentBattlePoints: 14, suggestedBattlePoints: 12, adjustmentTwoPlusSolos: true });

    expect(toSavedBudget(response)).toMatchObject({
      spent: 14, suggested: 12, left: -2, adjustments: { twoPlusSolos: true, noElites: false },
    });
  });
});

describe('buildEncounterPayload', () => {
  it('trims the name and sends an emptied description, so it can be cleared', () => {
    const payload = buildEncounterPayload({
      name: '  Goblin Ambush  ',
      description: '   ',
      partySize: 4,
      adjustments: {},
      environmentId: undefined,
      campaignId: undefined,
      tier: undefined,
      roster: [],
    });
    expect(payload.name).toBe('Goblin Ambush');
    expect(payload.description).toBe('');
  });

  it('sends what is in the fight, without what was taken out', () => {
    const roster: FightCopy[] = [
      { localId: 'a', adversaryId: 5, adversary: { id: 5, name: 'Goblin', tier: 1, adversaryType: 'MINION' }, label: 'Archer A', tierOverride: 3 },
      { localId: 'b', adversaryId: 6, adversary: { id: 6, name: 'Taken out', tier: 1, adversaryType: 'SOLO' }, removedAt: 1 },
    ];
    const payload = buildEncounterPayload({
      name: 'Goblin Ambush',
      description: '',
      partySize: 4,
      adjustments: {},
      environmentId: 9,
      campaignId: undefined,
      tier: undefined,
      roster,
    });
    expect(payload.adversaries).toEqual([{ adversaryId: 5, label: 'Archer A', tierOverride: 3 }]);
    expect(payload.environmentId).toBe(9);
  });
});

function buildEnvironmentResponse(overrides: Partial<EnvironmentResponse> = {}): EnvironmentResponse {
  return {
    id: 9,
    name: 'Collapsing Bridge',
    tier: 1,
    environmentType: 'TRAVERSAL',
    isOfficial: false,
    isPublic: false,
    expansionId: 1,
    createdAt: '2026-01-01T00:00:00',
    lastModifiedAt: '2026-01-01T00:00:00',
    ...overrides,
  };
}

describe('mapResponseToEnvironmentCard', () => {
  it('returns undefined when no environment is attached', () => {
    const response = buildEncounterResponse({ environmentId: undefined });
    expect(mapResponseToEnvironmentCard(response)).toBeUndefined();
  });

  it('maps the expanded environment straight from the response', () => {
    const response = buildEncounterResponse({ environmentId: 9, environment: buildEnvironmentResponse() });
    const card = mapResponseToEnvironmentCard(response);
    expect(card?.name).toBe('Collapsing Bridge');
    expect(card?.subtitleSecondary).toBe('Tier 1');
  });
});

describe('mapResponseToRoster', () => {
  it('maps expanded adversary details straight from the response', () => {
    const response = buildEncounterResponse({
      adversaries: [{ id: 10, adversaryId: 5, adversary: buildAdversaryApiResponse(), displayOrder: 0 }],
    });
    const roster = mapResponseToRoster(response);
    expect(roster).toHaveLength(1);
    expect(roster[0].localId).toBe('10');
    expect(roster[0].adversary.name).toBe('Goblin Scout');
  });

  it('sorts by displayOrder', () => {
    const response = buildEncounterResponse({
      adversaries: [
        { id: 1, adversaryId: 5, adversary: buildAdversaryApiResponse({ name: 'Second' }), displayOrder: 1 },
        { id: 2, adversaryId: 6, adversary: buildAdversaryApiResponse({ name: 'First' }), displayOrder: 0 },
      ],
    });
    const roster = mapResponseToRoster(response);
    expect(roster.map(r => r.adversary.name)).toEqual(['First', 'Second']);
  });

  it('keeps an entry without adversary data, or the next save would delete it', () => {
    const response = buildEncounterResponse({ adversaries: [{ id: 10, adversaryId: 5, displayOrder: 0 }] });
    expect(mapResponseToRoster(response)).toMatchObject([{ adversaryId: 5, adversary: { restricted: true } }]);
  });
});
