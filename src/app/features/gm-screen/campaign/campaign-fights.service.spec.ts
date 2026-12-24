import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { EncounterRunResponse } from '../../../shared/models/encounter-run-api.model';
import { CampaignFights } from './campaign-fights.service';
import { GmScreenContext } from './gm-screen-context.service';

const RUNS_URL = 'http://localhost:8080/api/dh/encounter-runs?status=ACTIVE&campaignId=7';

const run = (id: number, status: EncounterRunResponse['status'] = 'ACTIVE') => ({ id, status }) as EncounterRunResponse;

describe('CampaignFights', () => {
  let fights: CampaignFights;
  let httpMock: HttpTestingController;

  const ids = () => fights.inProgress().map(({ id }) => id);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext, CampaignFights] });
    httpMock = TestBed.inject(HttpTestingController);
    fights = TestBed.inject(CampaignFights);
    TestBed.tick();
    httpMock.expectNone(RUNS_URL);
    TestBed.inject(GmScreenContext).setCampaign({ id: 7 } as CampaignResponse);
    TestBed.tick();
  });

  afterEach(() => httpMock.verify());

  it('loads the fights in progress once the campaign is known', () => {
    httpMock.expectOne(RUNS_URL).flush([run(1), run(2)]);

    expect(ids()).toEqual([1, 2]);
  });

  it('takes in a fight that started, ended or was reopened here', () => {
    httpMock.expectOne(RUNS_URL).flush([run(1)]);

    fights.update(run(2));
    expect(ids()).toEqual([1, 2]);
    fights.update(run(1, 'COMPLETED'));
    expect(ids()).toEqual([2]);
    fights.update(run(1));
    expect(ids()).toEqual([2, 1]);
  });

  it('leaves out an answer from before a fight ended', () => {
    httpMock.expectOne(RUNS_URL).flush([run(1)]);
    fights.load().subscribe();
    fights.update(run(1, 'COMPLETED'));
    httpMock.expectOne(RUNS_URL).flush([run(1)]);

    expect(ids()).toEqual([]);
  });

  it('takes the newest of two answers, whichever comes last', () => {
    const first = httpMock.expectOne(RUNS_URL);
    fights.load().subscribe();
    httpMock.expectOne(RUNS_URL).flush([]);
    first.flush([run(1)]);

    expect(ids()).toEqual([]);
  });

  it('keeps the known fights when the list cannot be loaded, and loads it when the GM comes back', () => {
    httpMock.expectOne(RUNS_URL).flush([run(1)]);
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    httpMock.expectOne(RUNS_URL).flush('no', { status: 500, statusText: 'Server Error' });

    expect(ids()).toEqual([1]);
  });
});
