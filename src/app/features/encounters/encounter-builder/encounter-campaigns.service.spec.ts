import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignService } from '../../../shared/services/campaign.service';
import { EncounterCampaigns } from './encounter-campaigns.service';

const page = (content: object[]) =>
  of({ content, totalElements: content.length, totalPages: 1, currentPage: 0, pageSize: 100 }) as never;

describe('EncounterCampaigns', () => {
  let campaigns: EncounterCampaigns;
  let load: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), EncounterCampaigns,
        { provide: AuthService, useValue: { user: () => ({ id: 1 }) } },
      ],
    });
    load = vi.spyOn(TestBed.inject(CampaignService), 'getMyCampaigns').mockReturnValue(page([
      { id: 3, creatorId: 1, gameMasterIds: [1], playerIds: [] },
      { id: 4, creatorId: 2, gameMasterIds: [2], playerIds: [1] },
    ]));
    campaigns = TestBed.inject(EncounterCampaigns);
  });

  it('offers only the campaigns the user runs, not those they play in', () => {
    campaigns.load().subscribe();

    expect(campaigns.list()!.map(({ id }) => id)).toEqual([3]);
    expect(campaigns.find(4)).toBeUndefined();
  });

  it('says when they could not be loaded', () => {
    load.mockReturnValue(throwError(() => new Error('down')));

    campaigns.load().subscribe();

    expect([campaigns.failed(), campaigns.list()]).toEqual([true, null]);
  });
});
