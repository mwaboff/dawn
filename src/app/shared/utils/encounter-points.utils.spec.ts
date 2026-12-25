import { EncounterResponse } from '../models/encounter-api.model';
import { pointsText } from './encounter-points.utils';

const encounter = (partySize?: number) =>
  ({ partySize, spentBattlePoints: 9, suggestedBattlePoints: 14 }) as EncounterResponse;

describe('pointsText', () => {
  it('compares with the budget, short or in words', () => {
    expect([pointsText(encounter(4)), pointsText(encounter(4), 'long')]).toEqual(['9/14 pts', '9 of 14 points']);
  });

  it('says that the players are not set, and gives no budget then', () => {
    expect([pointsText(encounter()), pointsText(encounter(), 'long')])
      .toEqual(['9 pts, players not set', '9 points, players not set']);
  });
});
