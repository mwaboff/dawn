import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EncounterRunResponse } from '../../../shared/models/encounter-run-api.model';
import { RunPageFights } from './run-page-fights.service';

const RUNS_URL = 'http://localhost:8080/api/dh/encounter-runs';
const run = { id: 4, status: 'ACTIVE', adversaries: [] } as unknown as EncounterRunResponse;

describe('RunPageFights', () => {
  let list: RunPageFights;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), RunPageFights] });
    list = TestBed.inject(RunPageFights);
    http = TestBed.inject(HttpTestingController);
    list.setCampaign(7);
    list.reload();
  });

  afterEach(() => http.verify());

  it("lists the GM's own fights when they no longer run the campaign, and doesn't ask for it again", () => {
    http.expectOne(`${RUNS_URL}?campaignId=7`).flush('no', { status: 403, statusText: 'Forbidden' });
    http.expectOne(RUNS_URL).flush([run]);
    expect(list.all().map(({ id }) => id)).toEqual([4]);
    expect(list.campaignId()).toBeUndefined();

    list.setCampaign(7);
    http.expectNone(() => true);
  });

  it('fails like any list for another reason', () => {
    http.expectOne(`${RUNS_URL}?campaignId=7`).flush('no', { status: 500, statusText: 'Server Error' });
    expect(list.loadFailed()).toBe(true);
    expect(list.campaignId()).toBe(7);
  });
});
