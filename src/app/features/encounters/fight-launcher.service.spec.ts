import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../core/services/auth.service';
import { FightStarter } from '../../shared/components/encounter-run/fight-starter';
import { CampaignResponse } from '../../shared/models/campaign-api.model';
import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { CampaignService } from '../../shared/services/campaign.service';
import { LastFight } from '../../shared/services/last-fight.service';
import { FightLauncher } from './fight-launcher.service';

const inCampaign = { id: 42, encounterId: 3, campaignId: 7 } as EncounterRunResponse;
const without = { id: 43, encounterId: 3 } as EncounterRunResponse;
const runBy = (...gameMasterIds: number[]) => of({ id: 7, gameMasterIds } as CampaignResponse);
const ownPage = [['/encounters/3/run'], { queryParams: { fight: 42 }, replaceUrl: false }];

describe('FightLauncher', () => {
  let launcher: FightLauncher;
  let lastFight: LastFight;
  let navigate: ReturnType<typeof vi.spyOn>;
  let start: ReturnType<typeof vi.spyOn>;
  let campaign: ReturnType<typeof vi.spyOn>;
  let isAdmin: boolean;

  beforeEach(() => {
    localStorage.clear();
    isAdmin = false;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', children: [] }]),
        { provide: AuthService, useValue: { user: () => ({ id: 1 }), isAdmin: () => isAdmin } },
      ],
    });
    launcher = TestBed.inject(FightLauncher);
    lastFight = TestBed.inject(LastFight);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    start = vi.spyOn(TestBed.inject(FightStarter), 'start');
    campaign = vi.spyOn(TestBed.inject(CampaignService), 'getCampaign').mockReturnValue(runBy(1));
  });

  it("opens a campaign's fight on its GM screen, which is asked to show it", () => {
    launcher.open(inCampaign);

    expect(navigate).toHaveBeenCalledWith(['/campaign', 7, 'gm-screen'], { replaceUrl: false });
    expect([lastFight.requested(7), lastFight.read(7)]).toEqual([42, 42]);
    expect(start).not.toHaveBeenCalled();
  });

  it('takes the place of a page that only passes the fight on, so that Back does not lead there', () => {
    launcher.open(inCampaign, { replaceUrl: true });

    expect(navigate).toHaveBeenCalledWith(['/campaign', 7, 'gm-screen'], { replaceUrl: true });
  });

  it('opens a fight without a campaign on its own page', () => {
    launcher.open(without);

    expect(navigate).toHaveBeenCalledWith(['/encounters/3/run'], { queryParams: { fight: 43 }, replaceUrl: false });
    expect(campaign).not.toHaveBeenCalled();
  });

  it.each([
    ['only plays in it now', () => runBy(2)],
    ['is not in it any more', () => throwError(() => new Error('403'))],
  ])("opens the fight's own page for a GM who %s", (_, answer) => {
    campaign.mockReturnValue(answer());

    launcher.open(inCampaign);

    expect(navigate.mock.calls).toEqual([ownPage]);
    expect(lastFight.requested(7)).toBeNull();
  });

  it('lets an admin onto the GM screen of any campaign', () => {
    campaign.mockReturnValue(runBy(2));
    isAdmin = true;

    launcher.open(inCampaign);

    expect(navigate).toHaveBeenCalledWith(['/campaign', 7, 'gm-screen'], { replaceUrl: false });
  });

  it('does not take away a GM who has gone somewhere else meanwhile', async () => {
    const answer$ = new Subject<CampaignResponse>();
    campaign.mockReturnValue(answer$);
    launcher.open(inCampaign);

    await TestBed.inject(Router).navigateByUrl('/reference');
    answer$.next({ id: 7, gameMasterIds: [1] } as CampaignResponse);

    expect(navigate).not.toHaveBeenCalled();
  });

  it('starts a fight and then opens it, without asking about the campaign', () => {
    start.mockReturnValue(of(inCampaign));

    launcher.start(3, 7, '2026-01-01').subscribe();

    expect(start).toHaveBeenCalledWith(3, 7, '2026-01-01');
    expect(navigate).toHaveBeenCalledWith(['/campaign', 7, 'gm-screen'], { replaceUrl: false });
    expect(campaign).not.toHaveBeenCalled();
  });
});
