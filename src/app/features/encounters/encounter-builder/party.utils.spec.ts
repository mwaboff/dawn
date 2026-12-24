import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { partyOf } from './party.utils';

const campaign = (...levels: number[]) =>
  ({ playerCharacters: levels.map(level => ({ level })) }) as CampaignResponse;

describe('partyOf', () => {
  it('knows nothing without characters', () => {
    expect([partyOf(campaign()), partyOf({} as CampaignResponse)]).toEqual([null, null]);
  });

  it('takes the tier most characters are in', () => {
    expect(partyOf(campaign(1, 1, 5))).toEqual({ characters: 3, size: 3, tier: 1, lowestLevel: 1, highestLevel: 5 });
  });

  it('takes the higher tier when it is a tie, in whatever order', () => {
    expect([partyOf(campaign(1, 5))!.tier, partyOf(campaign(5, 1))!.tier]).toEqual([3, 3]);
  });

  it('counts twelve of them at most', () => {
    expect(partyOf(campaign(...Array<number>(21).fill(2)))).toMatchObject({ characters: 21, size: 12 });
  });
});
