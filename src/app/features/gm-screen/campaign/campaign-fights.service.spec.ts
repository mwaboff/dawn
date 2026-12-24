import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { EncounterRunResponse } from '../../../shared/models/encounter-run-api.model';
import { CampaignFights } from './campaign-fights.service';
import { GmScreenContext } from './gm-screen-context.service';

const RUNS_URL = 'http://localhost:8080/api/dh/encounter-runs?campaignId=7';

const run = (id: number, status: EncounterRunResponse['status'] = 'ACTIVE') => ({ id, status, adversaries: [] }) as unknown as EncounterRunResponse;

describe('CampaignFights', () => {
  let fights: CampaignFights;
  let httpMock: HttpTestingController;

  const comeBack = () => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext, CampaignFights] });
    httpMock = TestBed.inject(HttpTestingController);
    fights = TestBed.inject(CampaignFights);
    TestBed.tick();
  });

  afterEach(() => httpMock.verify());

  it('asks nothing until the campaign is known', () => {
    comeBack();
    httpMock.expectNone(() => true);
  });

  it("loads the campaign's fights with the page, and again when the GM comes back", () => {
    TestBed.inject(GmScreenContext).setCampaign({ id: 7 } as CampaignResponse);
    TestBed.tick();
    httpMock.expectOne(RUNS_URL).flush([run(1), run(2, 'COMPLETED')]);
    expect(fights.inProgress().map(({ id }) => id)).toEqual([1]);

    comeBack();
    httpMock.expectOne(RUNS_URL).flush([]);
    expect(fights.inProgress()).toEqual([]);
  });
});
