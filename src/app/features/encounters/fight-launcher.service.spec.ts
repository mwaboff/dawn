import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../core/services/auth.service';
import { FightStarter } from '../../shared/components/encounter-run/fight-starter';
import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { LastFight } from '../../shared/services/last-fight.service';
import { FightLauncher } from './fight-launcher.service';

const inCampaign = { id: 42, encounterId: 3, campaignId: 7 } as EncounterRunResponse;
const without = { id: 43, encounterId: 3 } as EncounterRunResponse;

describe('FightLauncher', () => {
  let launcher: FightLauncher;
  let lastFight: LastFight;
  let navigate: ReturnType<typeof vi.spyOn>;
  let start: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { user: () => ({ id: 1 }) } },
      ],
    });
    launcher = TestBed.inject(FightLauncher);
    lastFight = TestBed.inject(LastFight);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    start = vi.spyOn(TestBed.inject(FightStarter), 'start');
  });

  it("opens a campaign's fight on its GM screen, which is asked to show it", () => {
    launcher.open(inCampaign);

    expect(navigate).toHaveBeenCalledWith(['/campaign', 7, 'gm-screen']);
    expect([lastFight.requested(7), lastFight.read(7)]).toEqual([42, 42]);
    expect(start).not.toHaveBeenCalled();
  });

  it('opens a fight without a campaign on its own page', () => {
    launcher.open(without);

    expect(navigate).toHaveBeenCalledWith(['/encounters/3/run'], { queryParams: { fight: 43 } });
  });

  it('starts a fight and then opens it', () => {
    start.mockReturnValue(of(inCampaign));

    launcher.start(3, 7).subscribe();

    expect(start).toHaveBeenCalledWith(3, 7);
    expect(navigate).toHaveBeenCalledWith(['/campaign', 7, 'gm-screen']);
  });
});
