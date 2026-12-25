import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { encounterFight } from './encounter-fight';

const run = (status: 'ACTIVE' | 'COMPLETED', extra: Partial<EncounterRunResponse> = {}) =>
  ({ id: 1, encounterId: 3, campaignId: 7, status, ...extra }) as EncounterRunResponse;

describe('encounterFight', () => {
  it.each([
    ['none yet', [], 'new', 'Start fight'],
    ['one in progress', [run('ACTIVE')], 'inProgress', 'Open fight'],
    ['one that ended', [run('COMPLETED')], 'ended', 'Start again'],
    ['one that ended and one in progress', [run('COMPLETED'), run('ACTIVE', { id: 2 })], 'inProgress', 'Open fight'],
    ['fights of another encounter', [run('ACTIVE', { encounterId: 4 })], 'new', 'Start fight'],
    ['fights in another campaign', [run('ACTIVE', { campaignId: 8 }), run('COMPLETED', { campaignId: undefined })], 'new', 'Start fight'],
  ])('%s', (_, runs, state, label) => {
    expect(encounterFight(3, 7, runs)).toMatchObject({ state, label });
  });

  it('gives the fight to open only while one is in progress', () => {
    expect(encounterFight(3, 7, [run('ACTIVE', { id: 9 })]).run?.id).toBe(9);
    expect(encounterFight(3, 7, [run('COMPLETED')]).run).toBeUndefined();
  });

  it('counts fights without a campaign for an encounter without one', () => {
    expect(encounterFight(3, null, [run('ACTIVE', { campaignId: undefined })]).state).toBe('inProgress');
  });
});
